from pathlib import Path

import pytest
from slm_lab.config import Settings
from slm_lab.core.json_utils import parse_json_lenient


class TestSettings:
    def test_defaults(self) -> None:
        settings = Settings()
        assert settings.data_dir == Path("data")
        assert settings.db_path == Path("data/db/slm-lab.db")
        assert settings.datasets_dir == Path("data/datasets")

    def test_env_override(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("SLM_LAB_DATA_DIR", "/tmp/slm-lab-test-data")
        settings = Settings()
        assert settings.data_dir == Path("/tmp/slm-lab-test-data")
        assert settings.db_path == Path("/tmp/slm-lab-test-data/db/slm-lab.db")

    def test_ensure_dirs(self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("SLM_LAB_DATA_DIR", str(tmp_path / "data"))
        settings = Settings()
        settings.ensure_dirs()
        assert settings.db_path.parent.is_dir()
        assert settings.datasets_dir.is_dir()
        assert settings.reports_dir.is_dir()


class TestParseJsonLenient:
    def test_plain_json(self) -> None:
        value, err = parse_json_lenient('{"a": 1}')
        assert value == {"a": 1}
        assert err is None

    def test_code_fence(self) -> None:
        text = "Here you go:\n```json\n{\"a\": [1, 2]}\n```\nDone."
        value, err = parse_json_lenient(text)
        assert value == {"a": [1, 2]}
        assert err is None

    def test_prose_around_payload(self) -> None:
        value, err = parse_json_lenient('The answer is {"intent": "x"} as requested')
        assert value == {"intent": "x"}
        assert err is None

    def test_trailing_comma(self) -> None:
        value, err = parse_json_lenient('{"a": 1, "b": [1, 2,],}')
        assert value == {"a": 1, "b": [1, 2]}
        assert err is None

    def test_braces_inside_strings(self) -> None:
        value, err = parse_json_lenient('prefix {"text": "has } brace"} suffix')
        assert value == {"text": "has } brace"}
        assert err is None

    def test_garbage_returns_error(self) -> None:
        value, err = parse_json_lenient("no json here at all")
        assert value is None
        assert err is not None

    def test_empty(self) -> None:
        value, err = parse_json_lenient("   ")
        assert value is None
        assert err == "empty output"
