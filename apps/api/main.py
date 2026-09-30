"""SLM Lab API entry point.

Run from the repo root:
    uv run uvicorn apps.api.main:app --reload
"""

from asyncio import Lock
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import slm_lab
import yaml
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository
from slm_lab.adapters.storage.export.report_export import ReportExporter
from slm_lab.adapters.storage.prompt_file.prompt import YamlPromptRenderer
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.adapters.storage.sqlite.router_log import SqliteRouterLog
from slm_lab.config import Settings, load_settings
from slm_lab.core.errors import LabError, NotFoundError, ValidationError
from slm_lab.core.experiments.runner import ExperimentRunner
from slm_lab.evaluators import build_default_registry
from slm_lab.factory import ProviderManager

from .routers import datasets, experiments, health, models, traces
from .routers import router as router_api

_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    settings.ensure_dirs()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        await app.state.providers.release_all()
        app.state.db.close()

    app = FastAPI(title="SLM Lab API", version=slm_lab.__version__, lifespan=lifespan)

    registry = YamlModelRegistry(settings.models_config_path)
    db = Database(settings.db_path)

    app.state.settings = settings
    app.state.registry = registry
    app.state.providers = ProviderManager(registry, models_dir=settings.data_dir / "models")
    app.state.db = db
    router_config_path = settings.config_dir / "router.yaml"
    if router_config_path.exists():
        try:
            app.state.router_config = router_api.load_router_config(router_config_path)
        except (ValueError, yaml.YAMLError) as exc:
            raise RuntimeError(f"invalid router config: {exc}") from exc
    else:
        app.state.router_config = None
    app.state.dataset_repo = DatasetFileRepository(settings.datasets_dir)
    app.state.experiment_repo = SqliteExperimentRepository(db)
    app.state.run_repo = SqliteRunRepository(db)
    app.state.trace_repo = SqliteTraceRepository(db)
    app.state.router_log = SqliteRouterLog(db)
    app.state.evaluator_registry = build_default_registry()
    app.state.prompt_renderer = YamlPromptRenderer(settings.prompts_dir_resolved)
    app.state.report_exporter = ReportExporter(settings.reports_dir)
    app.state.runner = ExperimentRunner(
        registry=registry,
        dataset_repo=app.state.dataset_repo,
        experiment_repo=app.state.experiment_repo,
        run_repo=app.state.run_repo,
        trace_repo=app.state.trace_repo,
        evaluator_registry=app.state.evaluator_registry,
        providers=app.state.providers,
        prompt_renderer=app.state.prompt_renderer,
    )
    app.state.runner_lock = Lock()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router, prefix="/api")
    app.include_router(models.router, prefix="/api")
    app.include_router(datasets.router, prefix="/api")
    app.include_router(experiments.router, prefix="/api")
    app.include_router(traces.router, prefix="/api")
    app.include_router(router_api.router)

    @app.exception_handler(NotFoundError)
    async def not_found_handler(_: Request, exc: NotFoundError) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(exc)})

    @app.exception_handler(ValidationError)
    async def validation_error_handler(_: Request, exc: ValidationError) -> JSONResponse:
        return JSONResponse(status_code=400, content={"detail": str(exc)})

    @app.exception_handler(LabError)
    async def lab_error_handler(_: Request, exc: LabError) -> JSONResponse:
        return JSONResponse(status_code=500, content={"detail": str(exc)})

    return app


app = create_app()
