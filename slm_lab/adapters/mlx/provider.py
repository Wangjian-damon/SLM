"""MLX-LM model provider (Apple Silicon local runtime).

The mlx_lm import is deliberately deferred to first use so the API server and
core tests run on machines without MLX installed. Model weights are loaded
lazily on first chat call and can be released via unload().
"""

import asyncio
import json
import math
import threading
import time
from collections.abc import AsyncIterator, Iterator, Sequence
from pathlib import Path
from typing import Any

from slm_lab.core.domain.experiment import GenerationParams
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.domain.model import ModelDefinition
from slm_lab.core.errors import ErrorCategory, LabError
from slm_lab.core.json_utils import parse_json_lenient
from slm_lab.core.ports.provider import (
    ChatMessage,
    ChatResponse,
    ModelProvider,
    ProviderHealth,
    StructuredOutputResult,
)

_MIN_PREFIX_REUSE = 8


def _common_prefix_len(a: list[int], b: list[int]) -> int:
    n = min(len(a), len(b))
    i = 0
    while i < n and a[i] == b[i]:
        i += 1
    return i


def option_distribution(
    option_logprobs: dict[str, float], temperature: float | None = None
) -> dict[str, float]:
    """Softmax over option logprobs; temperature > 0 reshapes the spread.

    Monotone in the logprobs, so the argmax — and only the argmax — is
    invariant under temperature. Shared by the MLX provider (online) and the
    temperature-fitting script (offline refit from stored logprobs).
    """
    if temperature is not None and temperature <= 0:
        raise LabError(ErrorCategory.ARGUMENT_ERROR, "temperature must be > 0")
    scaled = (
        {option: logprob for option, logprob in option_logprobs.items()}
        if temperature is None
        else {option: logprob / temperature for option, logprob in option_logprobs.items()}
    )
    peak = max(scaled.values())
    exp_shifted = {option: math.exp(value - peak) for option, value in scaled.items()}
    mass = sum(exp_shifted.values())
    return {option: weight / mass for option, weight in exp_shifted.items()}


class MLXModelProvider(ModelProvider):
    def __init__(
        self, model: ModelDefinition, local_models_dir: Path | None = None
    ) -> None:
        self._definition = model
        self._local_models_dir = local_models_dir
        self._lock = threading.Lock()
        self._loaded = False
        self._model: Any = None
        self._tokenizer: Any = None
        self._last_peak_memory_mb: float | None = None
        # Direct-choice prefix reuse (opt-in via models.yaml extra):
        # one persistent per-layer KV cache; each score_choices call rewinds
        # it to the longest common prefix with the previous prompt and
        # prefills only the suffix.
        self._choice_prefix_cache_enabled = bool(
            (model.extra or {}).get("choice_prefix_cache", False)
        )
        self._choice_cache: list[Any] | None = None
        self._choice_cache_tokens: list[int] = []
        self._choice_lock = threading.Lock()
        # Generation-side shared prefix cache (structured_output_shared).
        self._generate_cache: list[Any] | None = None
        self._generate_cache_tokens: list[int] = []
        self._generate_lock = threading.Lock()

    @property
    def model_id(self) -> str:
        return self._definition.id

    @property
    def resolved_model_path(self) -> str:
        """Explicit local dir > data/models/<id> > HF repo id (needs network)."""
        model_path = self._definition.model_path
        if Path(model_path).exists():
            return model_path
        candidate = (
            self._local_models_dir / self._definition.id
            if self._local_models_dir is not None
            else None
        )
        if candidate is not None and (candidate / "config.json").exists():
            return str(candidate)
        return model_path

    async def chat(
        self, messages: Sequence[ChatMessage], params: GenerationParams | None = None
    ) -> ChatResponse:
        effective = params or GenerationParams()
        return await asyncio.to_thread(self._chat_blocking, list(messages), effective)

    async def score_choices(
        self,
        messages: Sequence[ChatMessage],
        options: Sequence[str],
        params: GenerationParams | None = None,
        temperature: float | None = None,
    ) -> StructuredOutputResult:
        if not options:
            raise LabError(
                ErrorCategory.ARGUMENT_ERROR, "score_choices requires at least one option"
            )
        return await asyncio.to_thread(
            self._score_choices_blocking, list(messages), list(options), temperature
        )

    async def health(self) -> ProviderHealth:
        if self._loaded:
            return ProviderHealth(healthy=True, detail="model loaded")
        if self._is_available():
            return ProviderHealth(healthy=True, detail="registered; loads on first call")
        return ProviderHealth(
            healthy=False,
            detail=f"model files not found locally or in HF cache: {self.resolved_model_path}",
        )

    async def unload(self) -> None:
        await asyncio.to_thread(self._unload_blocking)

    def is_loaded(self) -> bool:
        return self._loaded

    def stats(self) -> dict[str, Any] | None:
        if not self._loaded:
            return None
        return {
            "runtime": "mlx",
            "model_path": self.resolved_model_path,
            "last_peak_memory_mb": self._last_peak_memory_mb,
        }

    def _chat_blocking(
        self, messages: list[ChatMessage], params: GenerationParams
    ) -> ChatResponse:
        self._ensure_loaded()
        import mlx.core as mx
        from mlx_lm import stream_generate
        from mlx_lm.sample_utils import make_sampler

        assert self._model is not None and self._tokenizer is not None
        prompt_ids = self._prompt_ids(messages)
        # mlx-lm 0.31: sampling arrives as a sampler callable; seed is global
        # mlx RNG state set before the generation loop.
        if params.seed is not None:
            mx.random.seed(params.seed)
        sampler = make_sampler(
            temp=params.temperature, top_p=params.top_p if params.top_p < 1.0 else 0.0
        )
        generate_kwargs: dict[str, Any] = {
            "max_tokens": params.max_tokens,
            "sampler": sampler,
        }

        start = time.perf_counter()
        ttft_ms: float | None = None
        text_parts: list[str] = []
        final: Any = None
        for response in stream_generate(
            self._model, self._tokenizer, prompt_ids, **generate_kwargs
        ):
            if ttft_ms is None:
                ttft_ms = (time.perf_counter() - start) * 1000.0
            text_parts.append(response.text)
            final = response
        total_ms = (time.perf_counter() - start) * 1000.0

        text = "".join(text_parts)
        # Usage stats live on the final chunk; fall back to locally measured
        # values when the runtime does not report them.
        prompt_tokens = getattr(final, "prompt_tokens", None) if final is not None else None
        output_tokens = getattr(final, "generation_tokens", None) if final is not None else None
        if not output_tokens:
            output_tokens = len(text_parts)
        tokens_per_second = getattr(final, "generation_tps", None) if final is not None else None
        if not tokens_per_second and output_tokens and total_ms > 0:
            tokens_per_second = output_tokens / (total_ms / 1000.0)
        peak_memory_gb = getattr(final, "peak_memory", None) if final is not None else None
        if peak_memory_gb:
            # mlx-lm reports peak memory in GB; metrics are stored in MB.
            self._last_peak_memory_mb = float(peak_memory_gb) * 1024.0

        return ChatResponse(
            text=text,
            performance=PerformanceMetrics(
                total_latency_ms=total_ms,
                ttft_ms=ttft_ms,
                input_tokens=int(prompt_tokens) if prompt_tokens else None,
                output_tokens=int(output_tokens) if output_tokens else None,
                tokens_per_second=float(tokens_per_second) if tokens_per_second else None,
                peak_memory_mb=self._last_peak_memory_mb,
            ),
        )

    def _score_choices_blocking(
        self,
        messages: list[ChatMessage],
        options: list[str],
        temperature: float | None,
    ) -> StructuredOutputResult:
        """Direct choice readout via one forward pass (SemIf-style).

        Each option is mapped to the first token the model would emit for it
        at the answer position; the option distribution is the softmax of the
        corresponding logprobs. Nothing is sampled — `temperature` only
        reshapes the reported distribution (argmax invariant). Options
        sharing a first token are rejected — they cannot be told apart by
        first-token readout.

        With choice_prefix_cache enabled in models.yaml, the prompt prefix
        shared with the previous score_choices call is served from a
        persistent KV cache and only the suffix is prefilled. Cached and
        fresh prefills agree in exact arithmetic but can disagree after
        16-bit rounding on rare inputs — measure when enabling.
        """
        # Cases run sequentially through the runner; the lock only guards
        # against overlapping API-side calls.
        with self._choice_lock:
            return self._score_choices_locked(messages, options, temperature)

    def _score_choices_locked(
        self,
        messages: list[ChatMessage],
        options: list[str],
        temperature: float | None,
    ) -> StructuredOutputResult:
        self._ensure_loaded()
        import mlx.core as mx
        from mlx_lm.models.cache import make_prompt_cache

        assert self._model is not None and self._tokenizer is not None
        stripped_options = [option.strip() for option in options]
        if any(not option for option in stripped_options):
            raise LabError(
                ErrorCategory.ARGUMENT_ERROR, "options must be non-empty strings"
            )
        first_tokens = [
            int(token_ids[0])
            for token_ids in (
                self._tokenizer.encode(option, add_special_tokens=False)
                for option in stripped_options
            )
            if token_ids
        ]
        if len(first_tokens) != len(options):
            raise LabError(
                ErrorCategory.ARGUMENT_ERROR,
                f"option produced no tokens: {options!r}",
            )
        first_to_option: dict[int, str] = {}
        for option, token in zip(stripped_options, first_tokens, strict=True):
            if token in first_to_option:
                raise LabError(
                    ErrorCategory.ARGUMENT_ERROR,
                    f"options '{first_to_option[token]}' and '{option}' share the "
                    "same first token; direct readout cannot distinguish them",
                )
            first_to_option[token] = option

        prompt_ids = self._prompt_ids(messages)
        reused_prefix_tokens = 0
        if self._choice_prefix_cache_enabled:
            if self._choice_cache is None:
                self._choice_cache = make_prompt_cache(self._model)
                self._choice_cache_tokens = []
            common = _common_prefix_len(prompt_ids, self._choice_cache_tokens)
            # Keep at least one token in the suffix so a forward pass happens.
            common = min(common, len(prompt_ids) - 1)
            if common < _MIN_PREFIX_REUSE:
                common = 0
            for layer in self._choice_cache:
                if layer.offset > common:
                    if not layer.is_trimmable():
                        common = 0
                        break
                    layer.trim(layer.offset - common)
            reused_prefix_tokens = common
            start = time.perf_counter()
            logits = self._model(
                mx.array([prompt_ids[common:]]), cache=self._choice_cache
            )
            self._choice_cache_tokens = prompt_ids
        else:
            start = time.perf_counter()
            logits = self._model(mx.array([prompt_ids]))
        last_token_logprobs = logits[0, -1, :] - mx.logsumexp(logits[0, -1, :])
        option_logprobs = [float(last_token_logprobs[token].item()) for token in first_tokens]
        total_ms = (time.perf_counter() - start) * 1000.0

        logprobs_by_option = dict(
            zip(stripped_options, option_logprobs, strict=True)
        )
        probabilities = option_distribution(logprobs_by_option, temperature)
        predicted = max(probabilities, key=lambda option: probabilities[option])

        parsed: dict[str, Any] = {
            "predicted": predicted,
            "probabilities": probabilities,
            "option_logprobs": logprobs_by_option,
            "reused_prefix_tokens": reused_prefix_tokens,
        }
        raw_text = json.dumps(parsed, ensure_ascii=False)
        return StructuredOutputResult(
            raw_text=raw_text,
            parsed=parsed,
            parse_error=None,
            performance=PerformanceMetrics(
                total_latency_ms=total_ms,
                ttft_ms=total_ms,
                input_tokens=len(prompt_ids),
                output_tokens=0,
                tokens_per_second=None,
                peak_memory_mb=None,
            ),
        )

    async def structured_output_shared(
        self,
        messages: Sequence[ChatMessage],
        params: GenerationParams | None = None,
        schema: dict[str, Any] | None = None,
    ) -> StructuredOutputResult:
        effective = params or GenerationParams()
        response = await asyncio.to_thread(
            self._structured_output_shared_blocking, list(messages), effective
        )
        parsed, error = parse_json_lenient(response.text)
        return StructuredOutputResult(
            raw_text=response.text,
            parsed=parsed,
            parse_error=error,
            performance=response.performance,
        )

    def _structured_output_shared_blocking(
        self, messages: list[ChatMessage], params: GenerationParams
    ) -> ChatResponse:
        """Generation over a provider-managed prefix cache: consecutive calls
        sharing their prompt head (e.g. the entities stage in stage-major
        scheduling) prefill only their suffix. Same 16-bit caveat as the
        choice cache."""
        with self._generate_lock:
            self._ensure_loaded()
            import mlx.core as mx
            from mlx_lm import stream_generate
            from mlx_lm.sample_utils import make_sampler

            assert self._model is not None and self._tokenizer is not None
            prompt_ids = self._prompt_ids(messages)
            if self._generate_cache is None:
                from mlx_lm.models.cache import make_prompt_cache

                self._generate_cache = make_prompt_cache(self._model)
                self._generate_cache_tokens = []
            common = _common_prefix_len(prompt_ids, self._generate_cache_tokens)
            common = min(common, len(prompt_ids) - 1)
            if common < _MIN_PREFIX_REUSE:
                common = 0
            for layer in self._generate_cache:
                if layer.offset > common:
                    if not layer.is_trimmable():
                        common = 0
                        break
                    layer.trim(layer.offset - common)
            if params.seed is not None:
                mx.random.seed(params.seed)
            sampler = make_sampler(
                temp=params.temperature, top_p=params.top_p if params.top_p < 1.0 else 0.0
            )
            start = time.perf_counter()
            ttft_ms: float | None = None
            text_parts: list[str] = []
            final: Any = None
            for response in stream_generate(
                self._model,
                self._tokenizer,
                prompt_ids[common:],
                max_tokens=params.max_tokens,
                sampler=sampler,
                prompt_cache=self._generate_cache,
            ):
                if ttft_ms is None:
                    ttft_ms = (time.perf_counter() - start) * 1000.0
                text_parts.append(response.text)
                final = response
            total_ms = (time.perf_counter() - start) * 1000.0
            self._generate_cache_tokens = prompt_ids
            output_tokens = (
                getattr(final, "generation_tokens", None) if final is not None else None
            )
            if not output_tokens:
                output_tokens = len(text_parts)
            tokens_per_second = (
                getattr(final, "generation_tps", None) if final is not None else None
            )
            peak_memory_gb = (
                getattr(final, "peak_memory", None) if final is not None else None
            )
            if peak_memory_gb:
                self._last_peak_memory_mb = float(peak_memory_gb) * 1024.0
            return ChatResponse(
                text="".join(text_parts),
                performance=PerformanceMetrics(
                    total_latency_ms=total_ms,
                    ttft_ms=ttft_ms,
                    # Honest input size: the full prompt, even though only the
                    # suffix was computed thanks to the reused prefix.
                    input_tokens=len(prompt_ids),
                    output_tokens=int(output_tokens) if output_tokens else None,
                    tokens_per_second=(
                        float(tokens_per_second) if tokens_per_second else None
                    ),
                    peak_memory_mb=self._last_peak_memory_mb,
                ),
            )

    async def stream_chat(
        self, messages: Sequence[ChatMessage], params: GenerationParams | None = None
    ) -> AsyncIterator[dict]:
        """Stream chat deltas as dicts.

        Yields {"text": <delta>, "ttft_ms": <float | None>} per token and finally
        {"done": True, "performance": PerformanceMetrics}. Runs the blocking
        MLX generation in a worker thread and bridges chunks through a queue.
        """
        import asyncio

        effective = params or GenerationParams()
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        done = threading.Event()

        def run() -> None:
            try:
                for chunk in self._stream_blocking(list(messages), effective):
                    loop.call_soon_threadsafe(queue.put_nowait, chunk)
            except Exception as exc:
                loop.call_soon_threadsafe(queue.put_nowait, {"error": str(exc)})
            finally:
                done.set()

        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        while True:
            chunk = await queue.get()
            if "error" in chunk:
                raise RuntimeError(chunk["error"])
            yield chunk
            if chunk.get("done"):
                return

    def _stream_blocking(
        self, messages: list[ChatMessage], params: GenerationParams
    ) -> Iterator[dict]:
        self._ensure_loaded()
        import mlx.core as mx
        from mlx_lm import stream_generate
        from mlx_lm.sample_utils import make_sampler

        assert self._model is not None and self._tokenizer is not None
        prompt_ids = self._prompt_ids(messages)
        if params.seed is not None:
            mx.random.seed(params.seed)
        sampler = make_sampler(
            temp=params.temperature, top_p=params.top_p if params.top_p < 1.0 else 0.0
        )
        generate_kwargs: dict[str, Any] = {
            "max_tokens": params.max_tokens,
            "sampler": sampler,
        }
        start = time.perf_counter()
        ttft_ms: float | None = None
        final: Any = None
        for response in stream_generate(
            self._model, self._tokenizer, prompt_ids, **generate_kwargs
        ):
            if ttft_ms is None:
                ttft_ms = (time.perf_counter() - start) * 1000.0
            yield {"text": response.text, "ttft_ms": ttft_ms}
            final = response
        total_ms = (time.perf_counter() - start) * 1000.0
        prompt_tokens = getattr(final, "prompt_tokens", None) if final is not None else None
        output_tokens = getattr(final, "generation_tokens", None) if final is not None else None
        tokens_per_second = getattr(final, "generation_tps", None) if final is not None else None
        peak_memory_gb = getattr(final, "peak_memory", None) if final is not None else None
        if peak_memory_gb:
            self._last_peak_memory_mb = float(peak_memory_gb) * 1024.0
        yield {
            "done": True,
            "performance": PerformanceMetrics(
                total_latency_ms=total_ms,
                ttft_ms=ttft_ms,
                input_tokens=int(prompt_tokens) if prompt_tokens else None,
                output_tokens=int(output_tokens) if output_tokens else None,
                tokens_per_second=float(tokens_per_second) if tokens_per_second else None,
                peak_memory_mb=self._last_peak_memory_mb,
            ),
        }

    def _prompt_ids(self, messages: list[ChatMessage]) -> list[int]:
        assert self._tokenizer is not None
        raw = [{"role": m.role, "content": m.content} for m in messages]
        template_kwargs: dict[str, Any] = dict(
            self._definition.extra.get("chat_template_kwargs") or {}
        )
        rendered = self._tokenizer.apply_chat_template(
            raw, add_generation_prompt=True, tokenize=True, **template_kwargs
        )
        if isinstance(rendered, dict):  # some tokenizers return {"input_ids": [...]}
            rendered = rendered.get("input_ids", [])
        if isinstance(rendered, str):  # template applied without tokenization
            rendered = self._tokenizer.encode(rendered)
        return [int(token) for token in rendered]

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            if not self._is_available():
                raise LabError(
                    ErrorCategory.MODEL_ERROR,
                    f"model files not available locally: {self.resolved_model_path}; "
                    "run `uv run python scripts/download_models.py` first",
                )
            from mlx_lm import load

            loaded = load(self.resolved_model_path)
            self._model, self._tokenizer = loaded[0], loaded[1]
            self._loaded = True

    def _unload_blocking(self) -> None:
        with self._lock:
            self._model = None
            self._tokenizer = None
            self._loaded = False
            self._choice_cache = None
            self._choice_cache_tokens = []
            self._generate_cache = None
            self._generate_cache_tokens = []
            try:
                import mlx.core as mx

                mx.clear_cache()
            except Exception:  # pragma: no cover - cache clearing is best-effort
                pass

    def _is_available(self) -> bool:
        path = Path(self.resolved_model_path)
        if path.exists():
            return True
        try:
            from huggingface_hub import snapshot_download

            snapshot_download(self._definition.model_path, local_files_only=True)
            return True
        except Exception:
            return False
