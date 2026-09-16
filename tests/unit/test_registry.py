from pathlib import Path

import pytest
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry
from slm_lab.core.errors import NotFoundError, ValidationError

CONFIG_DIR = Path(__file__).resolve().parents[2] / "config"


def test_repo_models_yaml_loads_three_qwen_models() -> None:
    registry = YamlModelRegistry(CONFIG_DIR / "models.yaml")
    models = registry.list_models()
    assert [m.id for m in models] == ["qwen3-1.7b-4bit", "qwen3-4b-4bit", "qwen3-8b-4bit"]
    for model in models:
        assert model.runtime == "mlx"
        assert model.quantization == "4bit"
        assert model.model_path.startswith("mlx-community/Qwen3-")
        assert model.context_length > 0


def test_get_unknown_model_raises() -> None:
    registry = YamlModelRegistry(CONFIG_DIR / "models.yaml")
    with pytest.raises(NotFoundError):
        registry.get_model("nope")


def test_disabled_models_hidden_by_default(tmp_path: Path) -> None:
    yaml_file = tmp_path / "models.yaml"
    yaml_file.write_text(
        """
models:
  - id: m1
    name: M1
    runtime: mlx
    context_length: 1024
    model_path: org/m1
    enabled: false
  - id: m2
    name: M2
    runtime: mlx
    context_length: 1024
    model_path: org/m2
""",
        encoding="utf-8",
    )
    registry = YamlModelRegistry(yaml_file)
    assert [m.id for m in registry.list_models()] == ["m2"]
    assert [m.id for m in registry.list_models(include_disabled=True)] == ["m1", "m2"]


def test_duplicate_model_id_rejected(tmp_path: Path) -> None:
    yaml_file = tmp_path / "models.yaml"
    yaml_file.write_text(
        """
models:
  - id: m1
    name: M1
    runtime: mlx
    context_length: 1024
    model_path: org/m1
  - id: m1
    name: M1 again
    runtime: mlx
    context_length: 1024
    model_path: org/m1
""",
        encoding="utf-8",
    )
    with pytest.raises(ValidationError, match="duplicate model id"):
        YamlModelRegistry(yaml_file)


def test_invalid_entry_reports_index(tmp_path: Path) -> None:
    yaml_file = tmp_path / "models.yaml"
    yaml_file.write_text(
        """
models:
  - id: ok
    name: OK
    runtime: mlx
    context_length: 1024
    model_path: org/ok
  - id: broken
    name: Broken
    runtime: not-a-runtime
    context_length: -1
    model_path: org/broken
""",
        encoding="utf-8",
    )
    with pytest.raises(ValidationError, match="entry #1"):
        YamlModelRegistry(yaml_file)


def test_missing_registry_file(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        YamlModelRegistry(tmp_path / "missing.yaml")
