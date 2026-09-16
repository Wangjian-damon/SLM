"""Trace inspection API."""

from fastapi import APIRouter, Depends
from slm_lab.core.ports import TraceRepository

from ..deps import get_trace_repo

router = APIRouter(prefix="/traces", tags=["traces"])


@router.get("/{trace_id}")
def get_trace(trace_id: str, repo: TraceRepository = Depends(get_trace_repo)) -> dict:
    return repo.get(trace_id).model_dump(mode="json")
