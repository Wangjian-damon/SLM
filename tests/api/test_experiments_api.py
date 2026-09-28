import shutil
from pathlib import Path

import httpx
import pytest
from apps.api.main import create_app
from fastapi.testclient import TestClient
from slm_lab.config import Settings
from slm_lab.core.experiments.runner import ExperimentRunner

from tests.fakes import FakePool, FakeProvider, fake_model_def

REPO_ROOT = Path(__file__).resolve().parents[2]
REAL_CONFIG_DIR = REPO_ROOT / "config"
REAL_DATASETS_DIR = REPO_ROOT / "data" / "datasets"
REAL_PROMPTS_DIR = REPO_ROOT / "prompts"


@pytest.fixture()
def app(tmp_path: Path):  # type: ignore[no-untyped-def]
    data_dir = tmp_path / "data"
    settings = Settings(
        data_dir=data_dir,
        config_dir=REAL_CONFIG_DIR,
        prompts_dir=REAL_PROMPTS_DIR,
    )
    settings.ensure_dirs()
    # Copy the repo dataset asset so the file repo sees it.
    for dataset_dir in REAL_DATASETS_DIR.iterdir():
        if dataset_dir.is_dir():
            shutil.copytree(dataset_dir, settings.datasets_dir / dataset_dir.name)
    return create_app(settings)


def _wire_fake_runtime(
    app, model_id: str, texts: list[str] | None = None, text: str = "{}"  # type: ignore[no-untyped-def]
) -> None:
    provider = FakeProvider(fake_model_def(model_id), text=text, texts=texts)
    pool = FakePool([provider])
    app.state.providers = pool
    app.state.runner = ExperimentRunner(
        registry=app.state.registry,
        dataset_repo=app.state.dataset_repo,
        experiment_repo=app.state.experiment_repo,
        run_repo=app.state.run_repo,
        trace_repo=app.state.trace_repo,
        evaluator_registry=app.state.evaluator_registry,
        providers=pool,
        prompt_renderer=app.state.prompt_renderer,
    )
    return provider


CLASSIFICATION_CONFIG = {
    "name": "api-exp",
    "model_ids": ["qwen3-1.7b-4bit"],
    "dataset_id": "enterprise-navigator-semantic-router-v1",
    # Pinned so the run stays deterministic regardless of newer dataset versions.
    "dataset_version": "v1",
    "prompt_template_id": "semantic_router_v1",
    "evaluator_id": "classification",
    "evaluator_config": {"label_field": "intent", "classes": ["data_query", "calculation"]},
    "max_tokens": 64,
}


class TestExperimentLifecycle:
    def test_create_list_get(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            created = client.post("/api/experiments", json=CLASSIFICATION_CONFIG)
            assert created.status_code == 201
            experiment_id = created.json()["id"]
            assert created.json()["config"]["model_ids"] == ["qwen3-1.7b-4bit"]
            assert created.json()["config"]["generation"]["max_tokens"] == 64

            listed = client.get("/api/experiments").json()
            assert [e["id"] for e in listed] == [experiment_id]

            detail = client.get(f"/api/experiments/{experiment_id}").json()
            assert detail["name"] == "api-exp"

    def test_create_rejects_unknown_model(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            body = {**CLASSIFICATION_CONFIG, "model_ids": ["nope"]}
            assert client.post("/api/experiments", json=body).status_code == 400

    def test_create_rejects_unknown_evaluator(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            body = {**CLASSIFICATION_CONFIG, "evaluator_id": "entity"}
            assert client.post("/api/experiments", json=body).status_code == 400

    def test_create_rejects_invalid_evaluator_config(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            body = {**CLASSIFICATION_CONFIG, "evaluator_config": {"bogus": True}}
            assert client.post("/api/experiments", json=body).status_code == 400

    def test_create_rejects_unknown_prompt_template(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            body = {**CLASSIFICATION_CONFIG, "prompt_template_id": "missing_v9"}
            assert client.post("/api/experiments", json=body).status_code == 400

    def test_run_produces_runs_traces_and_benchmark(self, app) -> None:  # type: ignore[no-untyped-def]
        texts = ['{"intent": "data_query"}', '{"intent": "calculation"}']
        _wire_fake_runtime(app, "qwen3-1.7b-4bit", texts=texts)
        with TestClient(app) as client:
            created = client.post("/api/experiments", json=CLASSIFICATION_CONFIG)
            assert created.status_code == 201
            experiment_id = created.json()["id"]

            started = client.post(f"/api/experiments/{experiment_id}/run")
            assert started.status_code == 200
            assert started.json()["status"] == "started"

            runs = client.get(f"/api/experiments/{experiment_id}/runs").json()
            assert len(runs) == 1
            assert runs[0]["status"] == "COMPLETED"

            traces = client.get(f"/api/experiments/{experiment_id}/traces").json()
            assert len(traces) == 30  # full synthetic dataset
            assert all(t["response_text"] for t in traces)

            single = client.get(f"/api/traces/{traces[0]['id']}")
            assert single.status_code == 200
            assert single.json()["case_id"]

            benchmark = client.get(f"/api/experiments/{experiment_id}/benchmark").json()
            assert len(benchmark) == 1
            entry = benchmark[0]
            assert entry["model_id"] == "qwen3-1.7b-4bit"
            assert entry["case_count"] == 30
            assert entry["json_valid_rate"] is None  # classification has no json metric
            assert 0.0 <= entry["accuracy"] <= 1.0
            assert entry["p50_latency_ms"] == 1.5
            assert entry["avg_tokens_per_second"] == 100.0

    def test_run_unknown_experiment_404(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            response = client.post("/api/experiments/missing/run")
            assert response.status_code == 404


class TestRunLocking:
    async def test_run_returns_409_while_another_run_in_progress(self, app) -> None:  # type: ignore[no-untyped-def]
        _wire_fake_runtime(app, "qwen3-1.7b-4bit", text='{"intent": "data_query"}')
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            created = await client.post("/api/experiments", json=CLASSIFICATION_CONFIG)
            assert created.status_code == 201
            experiment_id = created.json()["id"]

            # Hold the single-run lock exactly as an in-flight run would.
            async with app.state.runner_lock:
                conflict = await client.post(f"/api/experiments/{experiment_id}/run")
                assert conflict.status_code == 409
                assert "in progress" in conflict.json()["detail"]

            # Once the lock is free, the same request starts the run.
            started = await client.post(f"/api/experiments/{experiment_id}/run")
            assert started.status_code == 200
            assert started.json()["status"] == "started"
            runs = await client.get(f"/api/experiments/{experiment_id}/runs")
            assert runs.status_code == 200
            assert len(runs.json()) == 1


class TestDatasetsApi:
    def test_list_and_get(self, app) -> None:  # type: ignore[no-untyped-def]
        with TestClient(app) as client:
            listed = client.get("/api/datasets").json()
            ids = [d["id"] for d in listed]
            assert "enterprise-navigator-semantic-router-v1" in ids
            entry = next(d for d in listed if d["id"] == ids[0])
            assert entry["case_count"] > 0
            assert entry["synthetic"] is True

            detail = client.get(f"/api/datasets/{ids[0]}").json()
            # Latest available version is served when no version is pinned.
            assert detail["version"] == detail["available_versions"][-1]
            assert len(detail["cases"]) == detail["case_count"]
            first_case = detail["cases"][0]
            assert first_case["expected"]["intent"]
