"""Model Playground API: registry inspection and direct inference."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from slm_lab.core.domain import GenerationParams, ModelDefinition
from slm_lab.core.errors import LabError, NotFoundError
from slm_lab.core.ports import ModelProvider, ModelRegistryPort
from slm_lab.core.ports.provider import ChatMessage, ChatResponse
from slm_lab.factory import ProviderManager

from ..deps import get_providers, get_registry

router = APIRouter(prefix="/models", tags=["models"])


class GenerateRequestBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: str | None = Field(default=None, description="Single-turn shorthand")
    messages: list[ChatMessage] | None = None
    max_tokens: int | None = Field(default=None, gt=0)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    top_p: float | None = Field(default=None, gt=0.0, le=1.0)
    seed: int | None = None


class ProviderStatus(BaseModel):
    model_id: str
    loaded: bool
    stats: dict | None = None


@router.get("")
def list_models(
    include_disabled: bool = False, registry: ModelRegistryPort = Depends(get_registry)
) -> list[ModelDefinition]:
    return registry.list_models(include_disabled=include_disabled)


@router.get("/{model_id}")
def get_model(
    model_id: str, registry: ModelRegistryPort = Depends(get_registry)
) -> ModelDefinition:
    try:
        return registry.get_model(model_id)
    except NotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/{model_id}/status")
async def provider_status(
    model_id: str, providers: ProviderManager = Depends(get_providers)
) -> ProviderStatus:
    try:
        provider = providers.get(model_id)
    except LabError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ProviderStatus(model_id=model_id, loaded=provider.is_loaded(), stats=provider.stats())


@router.post("/{model_id}/generate")
async def generate(
    model_id: str,
    body: GenerateRequestBody,
    providers: ProviderManager = Depends(get_providers),
) -> ChatResponse:
    if not body.prompt and not body.messages:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="provide 'prompt' or 'messages'",
        )
    overrides = body.model_dump(exclude_none=True, exclude={"prompt", "messages"})
    params = GenerationParams(**overrides)
    messages = body.messages or [ChatMessage(role="user", content=body.prompt or "")]
    try:
        provider: ModelProvider = await providers.get_loaded(model_id)
        return await provider.chat(messages, params)
    except NotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/{model_id}/health")
async def model_health(
    model_id: str, providers: ProviderManager = Depends(get_providers)
) -> dict:
    try:
        provider = providers.get(model_id)
        health = await provider.health()
    except LabError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return {"model_id": model_id, "healthy": health.healthy, "detail": health.detail}
