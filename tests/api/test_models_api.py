import pytest
from apps.api.main import create_app
from fastapi.testclient import TestClient
from slm_lab.factory import ProviderManager

from tests.fakes import FakeProvider, FakeRegistry, fake_model_def


@pytest.fixture()
def app():
    return create_app()


@pytest.fixture()
def client(app):  # type: ignore[no-untyped-def]
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def client_with_fake_provider(app):  # type: ignore[no-untyped-def]
    """Real registry (3 Qwen models from config/models.yaml) + fake runtime."""
    fake = FakeProvider(fake_model_def("qwen3-1.7b-4bit"))
    registry = FakeRegistry([fake_model_def("qwen3-1.7b-4bit")])
    app.state.providers = ProviderManager(registry)
    app.state.providers._providers["qwen3-1.7b-4bit"] = fake
    return fake, TestClient(app)


class TestHealth:
    def test_health(self, client) -> None:  # type: ignore[no-untyped-def]
        response = client.get("/api/health")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "ok"
        assert body["version"]


class TestModels:
    def test_list_models_from_repo_config(self, client) -> None:  # type: ignore[no-untyped-def]
        response = client.get("/api/models")
        assert response.status_code == 200
        ids = [m["id"] for m in response.json()]
        assert ids == ["qwen3-1.7b-4bit", "qwen3-4b-4bit", "qwen3-8b-4bit"]
        first = response.json()[0]
        assert first["runtime"] == "mlx"
        assert first["context_length"] > 0

    def test_get_model_detail(self, client) -> None:  # type: ignore[no-untyped-def]
        response = client.get("/api/models/qwen3-8b-4bit")
        assert response.status_code == 200
        assert response.json()["model_path"] == "mlx-community/Qwen3-8B-4bit"

    def test_get_unknown_model_404(self, client) -> None:  # type: ignore[no-untyped-def]
        response = client.get("/api/models/does-not-exist")
        assert response.status_code == 404


class TestGenerate:
    def test_generate_with_prompt(self, client_with_fake_provider) -> None:  # type: ignore[no-untyped-def]
        fake, client = client_with_fake_provider
        response = client.post(
            "/api/models/qwen3-1.7b-4bit/generate",
            json={"prompt": "hello", "max_tokens": 32, "temperature": 0.2},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["text"] == fake.text
        assert body["performance"]["total_latency_ms"] == 1.5
        assert body["performance"]["input_tokens"] == 5
        # params reached the provider
        _, params = fake.calls[0]
        assert params is not None
        assert params.max_tokens == 32
        assert params.temperature == 0.2

    def test_generate_with_messages(self, client_with_fake_provider) -> None:  # type: ignore[no-untyped-def]
        fake, client = client_with_fake_provider
        response = client.post(
            "/api/models/qwen3-1.7b-4bit/generate",
            json={
                "messages": [
                    {"role": "system", "content": "be terse"},
                    {"role": "user", "content": "hi"},
                ]
            },
        )
        assert response.status_code == 200
        messages, _ = fake.calls[0]
        assert [m.role for m in messages] == ["system", "user"]

    def test_generate_empty_body_400(self, client_with_fake_provider) -> None:  # type: ignore[no-untyped-def]
        _, client = client_with_fake_provider
        response = client.post("/api/models/qwen3-1.7b-4bit/generate", json={})
        assert response.status_code == 400

    def test_generate_unknown_model_404(self, client) -> None:  # type: ignore[no-untyped-def]
        response = client.post("/api/models/nope/generate", json={"prompt": "x"})
        assert response.status_code == 404

    def test_generate_invalid_params_422(self, client_with_fake_provider) -> None:  # type: ignore[no-untyped-def]
        _, client = client_with_fake_provider
        response = client.post(
            "/api/models/qwen3-1.7b-4bit/generate", json={"prompt": "x", "max_tokens": -5}
        )
        assert response.status_code == 422


class TestProviderStatus:
    def test_status_and_health(self, client_with_fake_provider) -> None:  # type: ignore[no-untyped-def]
        fake, client = client_with_fake_provider
        before = client.get("/api/models/qwen3-1.7b-4bit/status").json()
        assert before["loaded"] is False
        client.post("/api/models/qwen3-1.7b-4bit/generate", json={"prompt": "hi"})
        after = client.get("/api/models/qwen3-1.7b-4bit/status").json()
        assert after["loaded"] is True
        health = client.get("/api/models/qwen3-1.7b-4bit/health").json()
        assert health["healthy"] is True
        assert fake.load_count == 1
