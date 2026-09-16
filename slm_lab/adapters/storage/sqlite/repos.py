"""SQLite implementations of the experiment / run / trace repositories."""

import json
import sqlite3
from datetime import datetime

from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.domain.experiment import Experiment, ExperimentConfig
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.domain.run import Run, RunStatus
from slm_lab.core.domain.trace import Trace
from slm_lab.core.errors import NotFoundError


def _dump_dt(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _load_dt(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value is not None else None


class SqliteExperimentRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    def create(self, experiment: Experiment) -> Experiment:
        self._db.execute(
            """INSERT INTO experiments (id, name, description, config_json, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (
                experiment.id,
                experiment.name,
                experiment.description,
                experiment.config.model_dump_json(),
                experiment.created_at.isoformat(),
            ),
        )
        return experiment

    def get(self, experiment_id: str) -> Experiment:
        row = self._db.query_one("SELECT * FROM experiments WHERE id = ?", (experiment_id,))
        if row is None:
            raise NotFoundError("experiment", experiment_id)
        return Experiment(
            id=row["id"],
            name=row["name"],
            description=row["description"],
            config=ExperimentConfig.model_validate_json(row["config_json"]),
            created_at=datetime.fromisoformat(row["created_at"]),
        )

    def list_experiments(self) -> list[Experiment]:
        rows = self._db.query_all("SELECT * FROM experiments ORDER BY created_at DESC, id")
        return [
            Experiment(
                id=row["id"],
                name=row["name"],
                description=row["description"],
                config=ExperimentConfig.model_validate_json(row["config_json"]),
                created_at=datetime.fromisoformat(row["created_at"]),
            )
            for row in rows
        ]


class SqliteRunRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    def create(self, run: Run) -> Run:
        self._db.execute(
            """INSERT INTO runs (id, experiment_id, model_id, status, config_snapshot_json,
                                 started_at, finished_at, error_category, error_message, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                run.id,
                run.experiment_id,
                run.model_id,
                run.status.value,
                run.config_snapshot.model_dump_json(),
                _dump_dt(run.started_at),
                _dump_dt(run.finished_at),
                run.error_category,
                run.error_message,
                run.created_at.isoformat(),
            ),
        )
        return run

    def update(self, run: Run) -> Run:
        if self._db.query_one("SELECT 1 FROM runs WHERE id = ?", (run.id,)) is None:
            raise NotFoundError("run", run.id)
        self._db.execute(
            """UPDATE runs SET status = ?, started_at = ?, finished_at = ?,
                               error_category = ?, error_message = ? WHERE id = ?""",
            (
                run.status.value,
                _dump_dt(run.started_at),
                _dump_dt(run.finished_at),
                run.error_category,
                run.error_message,
                run.id,
            ),
        )
        return run

    def get(self, run_id: str) -> Run:
        row = self._db.query_one("SELECT * FROM runs WHERE id = ?", (run_id,))
        if row is None:
            raise NotFoundError("run", run_id)
        return self._to_run(row)

    def list_for_experiment(self, experiment_id: str) -> list[Run]:
        rows = self._db.query_all(
            "SELECT * FROM runs WHERE experiment_id = ? ORDER BY created_at, id",
            (experiment_id,),
        )
        return [self._to_run(row) for row in rows]

    def _to_run(self, row: sqlite3.Row) -> Run:
        r = row
        return Run(
            id=r["id"],
            experiment_id=r["experiment_id"],
            model_id=r["model_id"],
            status=RunStatus(r["status"]),
            config_snapshot=ExperimentConfig.model_validate_json(r["config_snapshot_json"]),
            started_at=_load_dt(r["started_at"]),
            finished_at=_load_dt(r["finished_at"]),
            error_category=r["error_category"],
            error_message=r["error_message"],
            created_at=datetime.fromisoformat(r["created_at"]),
        )


class SqliteTraceRepository:
    def __init__(self, db: Database) -> None:
        self._db = db

    def add(self, trace: Trace) -> None:
        self._db.execute(
            """INSERT INTO traces (id, experiment_id, run_id, model_id, case_id,
                                   case_input, case_expected_json, request_json,
                                   response_text, parsed_output_json, performance_json,
                                   evaluation_json, error_category, error_message, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                trace.id,
                trace.experiment_id,
                trace.run_id,
                trace.model_id,
                trace.case_id,
                trace.case_input,
                json.dumps(trace.case_expected, ensure_ascii=False)
                if trace.case_expected
                else None,
                json.dumps(trace.request, ensure_ascii=False),
                trace.response_text,
                json.dumps(trace.parsed_output, ensure_ascii=False)
                if trace.parsed_output is not None
                else None,
                trace.performance.model_dump_json(),
                trace.evaluation.model_dump_json() if trace.evaluation is not None else None,
                trace.error_category.value if trace.error_category is not None else None,
                trace.error_message,
                trace.created_at.isoformat(),
            ),
        )

    def get(self, trace_id: str) -> Trace:
        row = self._db.query_one("SELECT * FROM traces WHERE id = ?", (trace_id,))
        if row is None:
            raise NotFoundError("trace", trace_id)
        return self._to_trace(row)

    def list_for_run(self, run_id: str) -> list[Trace]:
        rows = self._db.query_all(
            "SELECT * FROM traces WHERE run_id = ? ORDER BY created_at, case_id", (run_id,)
        )
        return [self._to_trace(row) for row in rows]

    def list_for_experiment(self, experiment_id: str) -> list[Trace]:
        rows = self._db.query_all(
            "SELECT * FROM traces WHERE experiment_id = ? ORDER BY created_at, case_id",
            (experiment_id,),
        )
        return [self._to_trace(row) for row in rows]

    def _to_trace(self, row: sqlite3.Row) -> Trace:
        r = row
        parsed_output = json.loads(r["parsed_output_json"]) if r["parsed_output_json"] else None
        case_expected = json.loads(r["case_expected_json"]) if r["case_expected_json"] else {}
        evaluation = (
            EvaluationResult.model_validate_json(r["evaluation_json"])
            if r["evaluation_json"]
            else None
        )
        error_category = r["error_category"]
        return Trace(
            id=r["id"],
            experiment_id=r["experiment_id"],
            run_id=r["run_id"],
            model_id=r["model_id"],
            case_id=r["case_id"],
            case_input=r["case_input"],
            case_expected=case_expected,
            request=json.loads(r["request_json"]),
            response_text=r["response_text"],
            parsed_output=parsed_output,
            performance=PerformanceMetrics.model_validate_json(r["performance_json"]),
            evaluation=evaluation,
            error_category=error_category,
            error_message=r["error_message"],
            created_at=datetime.fromisoformat(r["created_at"]),
        )
