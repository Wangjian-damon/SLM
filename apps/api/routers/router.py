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
from slm_lab.adapters.storage.sqlite.router_log import RouterRequestRecord, now_iso
from slm_lab.core.routing.hybrid import HybridRouter, validate_stages

router = APIRouter(prefix="/api/router", tags=["router"])


class RouteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input: str = Field(min_length=1)


MAX_BATCH = 100


class RouteBatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inputs: list[str] = Field(min_length=1, max_length=MAX_BATCH)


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
    config: dict[str, Any] | None = getattr(request.app.state, "router_config", None)
    router_instance = await _build_router(request)
    result = await router_instance.route(question.input)
    if config is not None and config.get("log_requests"):
        # Serving stays request-scoped; collection failures must not break it.
        try:
            request.app.state.router_log.add(
                RouterRequestRecord(
                    created_at=now_iso(),
                    model_id=result["model_id"],
                    input=question.input,
                    decision=result["decision"],
                    confidence=result["confidence"],
                    latency_ms=result["latency_ms"],
                    stage_errors=result["stage_errors"],
                )
            )
        except Exception as exc:
            result["log_error"] = f"{type(exc).__name__}: {exc}"
    return result


@router.post("/route/batch")
async def route_batch(batch: RouteBatchRequest, request: Request) -> dict[str, Any]:
    router_instance = await _build_router(request)
    results = await router_instance.route_batch([q.strip() for q in batch.inputs])
    return {
        "results": results,
        "total_latency_ms": round(sum(r["latency_ms"] for r in results), 1),
    }


@router.get("/requests")
async def list_requests(request: Request, limit: int = 50) -> dict[str, Any]:
    log = getattr(request.app.state, "router_log", None)
    if log is None:
        raise HTTPException(status_code=503, detail="router log not available")
    return {"requests": [record.model_dump() for record in log.list_recent(limit=limit)]}
