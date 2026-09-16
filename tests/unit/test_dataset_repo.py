import pytest
from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository
from slm_lab.core.domain.dataset import Dataset, DatasetCase
from slm_lab.core.errors import NotFoundError, ValidationError


def _dataset(version: str = "v1", case_prefix: str = "c") -> Dataset:
    return Dataset(
        id="demo-ds",
        name="Demo Dataset",
        version=version,
        task_type="classification",
        description="demo",
        synthetic=True,
        cases=[
            DatasetCase(id=f"{case_prefix}1", input="q1", expected={"label": "a"}),
            DatasetCase(id=f"{case_prefix}2", input="q2", expected={"label": "b"}, tags=["x"]),
        ],
        tags=["demo"],
    )


@pytest.fixture()
def repo(tmp_path):  # type: ignore[no-untyped-def]
    return DatasetFileRepository(tmp_path / "datasets")


class TestDatasetFileRepository:
    def test_save_and_get(self, repo) -> None:  # type: ignore[no-untyped-def]
        dataset = _dataset()
        repo.save(dataset)
        loaded = repo.get("demo-ds", "v1")
        assert loaded == dataset
        assert loaded.synthetic is True

    def test_get_latest_version(self, repo) -> None:  # type: ignore[no-untyped-def]
        repo.save(_dataset(version="v1", case_prefix="a"))
        repo.save(_dataset(version="v10", case_prefix="b"))
        repo.save(_dataset(version="v2", case_prefix="c"))
        latest = repo.get("demo-ds")
        # Natural sort: v10 is the newest despite lexicographic order.
        assert latest.version == "v10"
        assert latest.cases[0].id == "b1"

    def test_list_versions_ordered(self, repo) -> None:  # type: ignore[no-untyped-def]
        repo.save(_dataset(version="v1"))
        repo.save(_dataset(version="v10"))
        repo.save(_dataset(version="v2"))
        assert repo.list_versions("demo-ds") == ["v1", "v2", "v10"]

    def test_list_datasets_returns_latest_of_each(self, repo, tmp_path) -> None:  # type: ignore[no-untyped-def]
        repo.save(_dataset(version="v1"))
        second = _dataset(version="v2", case_prefix="z")
        repo.save(second)
        listed = repo.list_datasets()
        assert len(listed) == 1
        assert listed[0].version == "v2"

    def test_get_missing(self, repo) -> None:  # type: ignore[no-untyped-def]
        with pytest.raises(NotFoundError):
            repo.get("nope")

    def test_get_missing_version(self, repo) -> None:  # type: ignore[no-untyped-def]
        repo.save(_dataset(version="v1"))
        with pytest.raises(NotFoundError):
            repo.get("demo-ds", "v9")

    def test_invalid_schema_fails_loudly(self, repo) -> None:  # type: ignore[no-untyped-def]
        repo.save(_dataset(version="v1"))
        path = repo._dir / "demo-ds" / "v1.json"
        path.write_text('{"id": "demo-ds"}', encoding="utf-8")  # missing required fields
        with pytest.raises(ValidationError, match="schema validation"):
            repo.get("demo-ds", "v1")

    def test_invalid_json_fails_loudly(self, repo) -> None:  # type: ignore[no-untyped-def]
        repo.save(_dataset(version="v1"))
        path = repo._dir / "demo-ds" / "v1.json"
        path.write_text("{not json", encoding="utf-8")
        with pytest.raises(ValidationError, match="not valid JSON"):
            repo.get("demo-ds", "v1")

    def test_bad_version_rejected_on_save(self, repo) -> None:  # type: ignore[no-untyped-def]
        with pytest.raises(ValidationError):
            repo.save(_dataset(version="../evil"))
