"""Hybrid semantic router serving endpoints.

POST /api/router/route: question in, router decision out — intent, domain,
stage, candidate_tools, entities plus per-field calibrated confidence.
Config comes from config/router.yaml (fitted per workload x model by
scripts/calibrate_workload.py). Serving is stateless: no traces, no
experiments.
"""

from typing import Any

import yaml
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from slm_lab.core.routing.hybrid import HybridRouter, validate_stages

router = APIRouter(prefix="/api/router", tags=["router"])


class RouteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input: str = Field(min_length=1)


def load_router_config(config_path: Any) -> dict[str, Any]:
    raw = yaml.safe_load(config_path.read_text(encoding="utf-8")) or {}
    stages = raw.get("stages") or []
    validate_stages(stages)
    if not raw.get("model_id"):
        raise ValueError("router config requires model_id")
    return raw


async def _build_router(request: Request) -> HybridRouter:
    config: dict[str, Any] | None = getattr(request.app.state, "router_config", None)
    if config is None:
        raise HTTPException(
            status_code=503,
            detail="router not configured: config/router.yaml missing or invalid",
        )
    provider = await request.app.state.providers.get_loaded(config["model_id"])
    return HybridRouter(
        stages=config["stages"],
        prompt_renderer=request.app.state.prompt_renderer,
        provider=provider,
        model_id=config["model_id"],
        timeout_seconds=config.get("timeout_seconds"),
    )


@router.get("/config")
async def get_config(request: Request) -> dict[str, Any]:
    config: dict[str, Any] | None = getattr(request.app.state, "router_config", None)
    if config is None:
        raise HTTPException(
            status_code=503,
            detail="router not configured: config/router.yaml missing or invalid",
        )
    return config


@router.post("/route")
async def route(question: RouteRequest, request: Request) -> dict[str, Any]:
    router_instance = await _build_router(request)
    return await router_instance.route(question.input)
