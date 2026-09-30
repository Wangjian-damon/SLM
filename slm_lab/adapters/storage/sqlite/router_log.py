"""SQLite persistence for router serving traffic.

Purpose: collect real questions + decisions so the per-workload calibration
workflow can be re-run against actual traffic (the v3 generalization test
established that fitted knobs must be validated on the deployment
distribution). Serving itself stays stateless — this is an opt-in sink,
enabled via router.yaml `log_requests`.

Content only: no user identifiers are stored.
"""

import json
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from slm_lab.adapters.storage.sqlite.db import Database


class RouterRequestRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: int | None = None
    created_at: str
    model_id: str
    input: str
    decision: dict[str, Any] = Field(default_factory=dict)
    confidence: dict[str, dict[str, float]] = Field(default_factory=dict)
    latency_ms: float = 0.0
    stage_errors: list[str] = Field(default_factory=list)


class SqliteRouterLog:
    def __init__(self, db: Database) -> None:
        self._db = db

    def add(self, record: RouterRequestRecord) -> RouterRequestRecord:
        self._db.execute(
            "INSERT INTO router_requests "
            "(created_at, model_id, input, decision_json, confidence_json, "
            "latency_ms, stage_errors_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                record.created_at,
                record.model_id,
                record.input,
                json.dumps(record.decision, ensure_ascii=False),
                json.dumps(record.confidence, ensure_ascii=False),
                record.latency_ms,
                json.dumps(record.stage_errors, ensure_ascii=False),
            ),
        )
        return record

    def list_recent(self, limit: int = 50) -> list[RouterRequestRecord]:
        rows = self._db.query_all(
            "SELECT id, created_at, model_id, input, decision_json, "
            "confidence_json, latency_ms, stage_errors_json "
            "FROM router_requests ORDER BY id DESC LIMIT ?",
            (limit,),
        )
        return [
            RouterRequestRecord(
                id=row[0],
                created_at=row[1],
                model_id=row[2],
                input=row[3],
                decision=json.loads(row[4]) if row[4] else {},
                confidence=json.loads(row[5]) if row[5] else {},
                latency_ms=row[6] or 0.0,
                stage_errors=json.loads(row[7]) if row[7] else [],
            )
            for row in rows
        ]


def now_iso() -> str:
    return datetime.now(UTC).isoformat()
