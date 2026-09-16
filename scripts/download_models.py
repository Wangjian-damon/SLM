"""Download registered models into data/models/<model_id>/ via ModelScope.

Why: huggingface.co direct access is unreliable from some networks while
modelscope.cn mirrors mlx-community repos at full speed. The script:

1. reads config/models.yaml (single source of truth for what to download),
2. for each unique mlx model_path that looks like an HF repo id, downloads all
   files from https://modelscope.cn/models/<repo> into data/models/<model_id>/,
   with HTTP Range resume support,
3. is idempotent: files already present with the right size are skipped.

Usage: uv run python scripts/download_models.py [--model qwen3-1.7b-4bit]
At runtime MLXModelProvider resolves data/models/<model_id>/ first, so once a
model is downloaded here no network access is needed to run it.
"""

import argparse
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry
from slm_lab.config import load_settings
from slm_lab.core.domain.model import ModelRuntime

MODELSCOPE_BASE = "https://modelscope.cn"
CHUNK_SIZE = 1 << 20


def list_repo_files(repo: str) -> list[tuple[str, int]]:
    url = f"{MODELSCOPE_BASE}/api/v1/models/{repo}/repo/files"
    with httpx.Client(timeout=30) as client:
        response = client.get(url, params={"Recursive": "true"})
        response.raise_for_status()
        payload = response.json()
    if payload.get("Code") != 200:
        raise RuntimeError(f"ModelScope API error for {repo}: {payload.get('Message')}")
    files: list[tuple[str, int]] = []
    for entry in payload["Data"]["Files"]:
        if entry.get("Type") == "blob":
            files.append((entry["Path"], int(entry.get("Size") or 0)))
    return files


def download_file(repo: str, relative_path: str, size: int, target: Path) -> str:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.stat().st_size == size and size > 0:
        return "skip"
    url = f"{MODELSCOPE_BASE}/models/{repo}/resolve/master/{relative_path}"
    headers: dict[str, str] = {}
    mode = "wb"
    if target.exists():
        existing = target.stat().st_size
        if existing > 0 and (size == 0 or existing < size):
            headers["Range"] = f"bytes={existing}-"
            mode = "ab"
    with httpx.Client(
        timeout=60, follow_redirects=True
    ) as client, client.stream("GET", url, headers=headers) as response:
            if response.status_code == 416:  # already complete
                return "skip"
            response.raise_for_status()
            with target.open(mode) as handle:
                for chunk in response.iter_bytes(chunk_size=CHUNK_SIZE):
                    handle.write(chunk)
    if size and target.stat().st_size != size:
        raise RuntimeError(f"size mismatch for {relative_path}: {target.stat().st_size} != {size}")
    return "downloaded"


def download_model(repo: str, destination: Path) -> None:
    files = list_repo_files(repo)
    print(f"[{repo}] {len(files)} files -> {destination}", flush=True)

    def work(item: tuple[str, int]) -> tuple[str, str]:
        path, size = item
        outcome = download_file(repo, path, size, destination / path)
        return path, outcome

    with ThreadPoolExecutor(max_workers=4) as pool:
        for path, outcome in pool.map(work, files):
            print(f"  {outcome:>10} {path}", flush=True)
    print(f"[{repo}] done", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", help="download a single model id instead of all mlx models")
    args = parser.parse_args()

    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    models = registry.list_models(include_disabled=True)
    if args.model:
        models = [m for m in models if m.id == args.model]
        if not models:
            print(f"unknown model id: {args.model}", file=sys.stderr)
            return 1

    targets: list[tuple[str, Path]] = []
    for model in models:
        if model.runtime != ModelRuntime.MLX:
            continue
        if Path(model.model_path).exists():  # already a local path
            print(f"[{model.id}] model_path is a local dir, nothing to do: {model.model_path}")
            continue
        if "/" not in model.model_path:
            print(f"[{model.id}] model_path is not an HF repo id, skipping: {model.model_path}")
            continue
        targets.append((model.model_path, settings.data_dir / "models" / model.id))

    if not targets:
        print("nothing to download")
        return 0

    failed = False
    for repo, destination in targets:
        try:
            download_model(repo, destination)
        except Exception as exc:
            failed = True
            print(f"[{repo}] FAILED: {exc}", file=sys.stderr, flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
