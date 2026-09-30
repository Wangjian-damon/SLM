"""API tests for the hybrid router serving endpoints."""

import shutil
from pathlib import Path

import pytest
from apps.api.main import create_app
from fastapi.testclient import TestClient
from slm_lab.config import Settings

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
    for dataset_dir in REAL_DATASETS_DIR.iterdir():
        if dataset_dir.is_dir():
            shutil.copytree(dataset_dir, settings.datasets_dir / dataset_dir.name)
    return create_app(settings)


def _wire_fake_runtime(app, choice_outputs: list[str]) -> None:  # type: ignore[no-untyped-def]
    provider = FakeProvider(
        fake_model_def("qwen3-4b-4bit"),
        choice_outputs=choice_outputs,
        text='{"company": "Acme"}',
    )
    app.state.providers = FakePool([provider])


class TestRouterApi:
    def test_config_endpoint_serves_fitted_config(self, app) -> None:  # type: ignore[no-untyped-def]
        client = TestClient(app)
        response = client.get("/api/router/config")
        assert response.status_code == 200
        config = response.json()
        assert config["model_id"] == "qwen3-4b-4bit"
        assert [stage["id"] for stage in config["stages"]] == [
            "intent",
            "domain",
            "stage",
            "candidate_tools",
            "entities",
        ]

    def test_route_returns_decision_and_confidence(self, app) -> None:  # type: ignore[no-untyped-def]
        _wire_fake_runtime(
            app,
            choice_outputs=["data_query", "finance", "active", "query_business_data"],
        )
        client = TestClient(app)
        response = client.post("/api/router/route", json={"input": "查一下 Acme 本月的回款。"})
        assert response.status_code == 200
        body = response.json()
        assert body["decision"]["intent"] == "data_query"
        assert body["decision"]["candidate_tools"] == ["query_business_data"]
        assert body["decision"]["entities"] == {"company": "Acme"}
        assert body["confidence"]["intent"]["data_query"] == pytest.approx(0.8, rel=1e-3)
        assert body["stage_errors"] == []
        assert body["model_id"] == "qwen3-4b-4bit"

    def test_route_rejects_empty_input(self, app) -> None:  # type: ignore[no-untyped-def]
        client = TestClient(app)
        response = client.post("/api/router/route", json={"input": ""})
        assert response.status_code == 422

    def test_route_with_unregistered_model_fails_gracefully(self, app) -> None:  # type: ignore[no-untyped-def]
        # The config points at qwen3-4b-4bit; a pool that only holds another
        # model makes the registry lookup fail deterministically.
        app.state.providers = FakePool(
            [FakeProvider(fake_model_def("some-other-model"))]
        )
        client = TestClient(app)
        response = client.post("/api/router/route", json={"input": "问题"})
        assert response.status_code == 404


class TestRouterTrafficCollection:
    def test_route_persists_request_when_enabled(self, app) -> None:  # type: ignore[no-untyped-def]
        _wire_fake_runtime(
            app,
            choice_outputs=["data_query", "finance", "active", "query_business_data"],
        )
        client = TestClient(app)
        response = client.post("/api/router/route", json={"input": "采集测试问题"})
        assert response.status_code == 200
        assert "log_error" not in response.json()
        recent = client.get("/api/router/requests?limit=10").json()["requests"]
        assert len(recent) == 1
        assert recent[0]["input"] == "采集测试问题"
        assert recent[0]["decision"]["intent"] == "data_query"

    def test_collection_disabled_leaves_no_rows(self, app) -> None:  # type: ignore[no-untyped-def]
        _wire_fake_runtime(app, choice_outputs=["a", "b", "c", "d"])
        app.state.router_config = dict(app.state.router_config)
        app.state.router_config["log_requests"] = False
        client = TestClient(app)
        response = client.post("/api/router/route", json={"input": "不应入库"})
        assert response.status_code == 200
        assert client.get("/api/router/requests").json()["requests"] == []


class TestRouterBatchApi:
    def test_batch_returns_results_in_order(self, app) -> None:  # type: ignore[no-untyped-def]
        _wire_fake_runtime(
            app,
            choice_outputs=[
                "data_query",
                "data_query",
                "data_query",
                "query_business_data",
                "query_business_data",
                "query_business_data",
            ],
        )
        client = TestClient(app)
        response = client.post(
            "/api/router/route/batch",
            json={"inputs": ["问题一", "问题二", "问题三"]},
        )
        assert response.status_code == 200
        body = response.json()
        assert [r["input"] for r in body["results"]] == ["问题一", "问题二", "问题三"]
        assert all(r["decision"]["intent"] == "data_query" for r in body["results"])
        assert body["total_latency_ms"] > 0

    def test_batch_rejects_empty_and_oversized(self, app) -> None:  # type: ignore[no-untyped-def]
        client = TestClient(app)
        assert client.post("/api/router/route/batch", json={"inputs": []}).status_code == 422
        assert (
            client.post(
                "/api/router/route/batch", json={"inputs": ["q"] * 101}
            ).status_code
            == 422
        )
