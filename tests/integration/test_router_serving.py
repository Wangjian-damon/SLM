"""Integration smoke for the router serving path (real MLX model).

Gated: run with `SLM_LAB_INTEGRATION=1 uv run pytest tests/integration`.
"""

import os

import pytest
from apps.api.main import create_app
from fastapi.testclient import TestClient
from slm_lab.config import load_settings

pytestmark = [
    pytest.mark.skipif(
        os.environ.get("SLM_LAB_INTEGRATION") != "1",
        reason="integration tests require SLM_LAB_INTEGRATION=1",
    ),
]


def test_router_endpoint_real_model() -> None:
    app = create_app(load_settings())
    client = TestClient(app)
    config = client.get("/api/router/config").json()
    assert config["model_id"] == "qwen3-4b-4bit"
    response = client.post(
        "/api/router/route", json={"input": "帮我看一下 Acme 公司本季度的回款金额是多少。"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["decision"]["intent"] == "data_query"
    assert body["decision"]["domain"] == "finance"
    assert body["decision"]["entities"].get("company")
    assert body["confidence"]["intent"]
    assert body["latency_ms"] > 0
    assert body["stage_errors"] == []
