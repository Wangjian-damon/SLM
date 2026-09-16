"""Dataset browsing API (read-only; datasets are versioned file assets)."""

from fastapi import APIRouter, Depends, Query
from slm_lab.core.ports import DatasetRepository

from ..deps import get_dataset_repo

router = APIRouter(prefix="/datasets", tags=["datasets"])


@router.get("")
def list_datasets(repo: DatasetRepository = Depends(get_dataset_repo)) -> list[dict]:
    return [
        {
            "id": dataset.id,
            "name": dataset.name,
            "version": dataset.version,
            "task_type": dataset.task_type,
            "description": dataset.description,
            "synthetic": dataset.synthetic,
            "tags": dataset.tags,
            "case_count": len(dataset.cases),
            "available_versions": repo.list_versions(dataset.id),
        }
        for dataset in repo.list_datasets()
    ]


@router.get("/{dataset_id}")
def get_dataset(
    dataset_id: str,
    version: str | None = Query(default=None),
    repo: DatasetRepository = Depends(get_dataset_repo),
) -> dict:
    dataset = repo.get(dataset_id, version)
    return {
        **dataset.model_dump(mode="json"),
        "case_count": len(dataset.cases),
        "available_versions": repo.list_versions(dataset_id),
    }
