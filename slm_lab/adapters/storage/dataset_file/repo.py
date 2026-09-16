"""Filesystem dataset repository: one JSON file per (dataset id, version).

Layout: <datasets_dir>/<dataset_id>/<version>.json
Files are the asset; they are fully validated through the Dataset schema on
every read, so a malformed file fails loudly instead of poisoning a benchmark.
"""

import json
import re
from pathlib import Path

from slm_lab.core.domain.dataset import Dataset
from slm_lab.core.errors import NotFoundError, ValidationError

_VERSION_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


class DatasetFileRepository:
    def __init__(self, datasets_dir: Path) -> None:
        self._dir = datasets_dir

    def save(self, dataset: Dataset) -> None:
        self._validate_version(dataset.version)
        folder = self._dir / dataset.id
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{dataset.version}.json"
        payload = dataset.model_dump(mode="json")
        tmp_path = path.with_suffix(".json.tmp")
        tmp_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp_path.replace(path)

    def get(self, dataset_id: str, version: str | None = None) -> Dataset:
        versions = self.list_versions(dataset_id)
        if not versions:
            raise NotFoundError("dataset", dataset_id)
        if version is None:
            version = versions[-1]
        elif version not in versions:
            raise NotFoundError("dataset version", f"{dataset_id}@{version}")
        path = self._dir / dataset_id / f"{version}.json"
        return self._load(path)

    def list_datasets(self) -> list[Dataset]:
        datasets: list[Dataset] = []
        if not self._dir.exists():
            return datasets
        for folder in sorted(self._dir.iterdir()):
            if not folder.is_dir():
                continue
            versions = self.list_versions(folder.name)
            if versions:
                datasets.append(self.get(folder.name, versions[-1]))
        return datasets

    def list_versions(self, dataset_id: str) -> list[str]:
        folder = self._dir / dataset_id
        if not folder.is_dir():
            return []
        versions = [p.stem for p in folder.glob("*.json")]
        return sorted(versions, key=self._version_sort_key)

    def _load(self, path: Path) -> Dataset:
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValidationError(f"dataset file {path} is not valid JSON: {exc}") from exc
        try:
            return Dataset.model_validate(raw)
        except Exception as exc:
            raise ValidationError(f"dataset file {path} failed schema validation: {exc}") from exc

    def _validate_version(self, version: str) -> None:
        if not _VERSION_RE.match(version):
            raise ValidationError(f"invalid dataset version: {version!r}")

    def _version_sort_key(self, version: str) -> tuple:
        # Natural sort: split digit runs so v2 > v10.
        return tuple(int(part) if part.isdigit() else part for part in re.split(r"(\d+)", version))
