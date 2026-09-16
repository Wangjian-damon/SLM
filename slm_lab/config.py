"""Application settings.

Loaded from config/settings.yaml with SLM_LAB_ env overrides. Paths may be
relative to the working directory (repo root when launched via uv).
"""

from pathlib import Path

from pydantic import Field
from pydantic_settings import (
    BaseSettings,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
    YamlConfigSettingsSource,
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SLM_LAB_",
        env_nested_delimiter="__",
        yaml_file="config/settings.yaml",
        yaml_file_encoding="utf-8",
        extra="ignore",
    )

    data_dir: Path = Path("data")
    config_dir: Path = Path("config")
    prompts_dir: Path | None = Field(
        default=None, description="Defaults to <repo>/prompts when unset"
    )
    db_filename: str = "slm-lab.db"

    @property
    def datasets_dir(self) -> Path:
        return self.data_dir / "datasets"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "db" / self.db_filename

    @property
    def reports_dir(self) -> Path:
        return self.data_dir / "reports"

    @property
    def models_config_path(self) -> Path:
        return self.config_dir / "models.yaml"

    @property
    def prompts_dir_resolved(self) -> Path:
        return self.prompts_dir if self.prompts_dir is not None else Path("prompts")

    def ensure_dirs(self) -> None:
        for directory in (self.datasets_dir, self.db_path.parent, self.reports_dir):
            directory.mkdir(parents=True, exist_ok=True)

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        return (
            init_settings,
            env_settings,
            YamlConfigSettingsSource(settings_cls),
            file_secret_settings,
        )


def load_settings() -> Settings:
    settings = Settings()
    settings.ensure_dirs()
    return settings
