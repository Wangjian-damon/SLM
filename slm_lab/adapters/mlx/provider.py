"""MLX-LM model provider (Apple Silicon local runtime).

The mlx_lm import is deliberately deferred to first use so the API server and
core tests run on machines without MLX installed. Model weights are loaded
lazily on first chat call and can be released via unload().
"""

import asyncio
import threading
import time
from collections.abc import AsyncIterator, Iterator, Sequence
from pathlib import Path
from typing import Any

from slm_lab.core.domain.experiment import GenerationParams
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.domain.model import ModelDefinition
from slm_lab.core.errors import ErrorCategory, LabError
from slm_lab.core.ports.provider import (
    ChatMessage,
    ChatResponse,
    ModelProvider,
    ProviderHealth,
)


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
