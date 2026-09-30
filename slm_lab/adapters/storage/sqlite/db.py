"""SQLite storage: schema management and a small connection wrapper.

Schema versions are tracked via PRAGMA user_version; migrations are plain SQL
scripts applied in order.
"""

import sqlite3
import threading
from pathlib import Path

SCHEMA_MIGRATIONS: list[tuple[int, str]] = [
    (
        1,
        """
        CREATE TABLE IF NOT EXISTS experiments (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            config_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY,
            experiment_id TEXT NOT NULL REFERENCES experiments(id),
            model_id TEXT NOT NULL,
            status TEXT NOT NULL,
            config_snapshot_json TEXT NOT NULL,
            started_at TEXT,
            finished_at TEXT,
            error_category TEXT,
            error_message TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_runs_experiment ON runs(experiment_id);

        CREATE TABLE IF NOT EXISTS traces (
            id TEXT PRIMARY KEY,
            experiment_id TEXT NOT NULL,
            run_id TEXT NOT NULL REFERENCES runs(id),
            model_id TEXT NOT NULL,
            case_id TEXT NOT NULL,
            request_json TEXT NOT NULL,
            response_text TEXT,
            parsed_output_json TEXT,
            performance_json TEXT NOT NULL,
            evaluation_json TEXT,
            error_category TEXT,
            error_message TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_traces_run ON traces(run_id);
        CREATE INDEX IF NOT EXISTS idx_traces_experiment ON traces(experiment_id);
        CREATE INDEX IF NOT EXISTS idx_traces_case ON traces(experiment_id, case_id);
        """,
    ),
    (
        2,
        """
        ALTER TABLE traces ADD COLUMN case_input TEXT NOT NULL DEFAULT '';
        ALTER TABLE traces ADD COLUMN case_expected_json TEXT;
        """,
    ),
    (
        3,
        """
        CREATE TABLE IF NOT EXISTS router_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            model_id TEXT NOT NULL,
            input TEXT NOT NULL,
            decision_json TEXT,
            confidence_json TEXT,
            latency_ms REAL,
            stage_errors_json TEXT
        )
        """,
    ),
]


class Database:
    """Single shared SQLite connection with WAL and serialized access.

    Workloads here are low-frequency (runs write one row per case), so a
    lock-guarded connection is sufficient and keeps transactional behavior
    predictable.
    """

    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA foreign_keys=ON")
        self._migrate()

    def _migrate(self) -> None:
        current = self._conn.execute("PRAGMA user_version").fetchone()[0]
        for version, script in SCHEMA_MIGRATIONS:
            if version > current:
                self._conn.executescript(script)
                self._conn.execute(f"PRAGMA user_version = {version}")
                self._conn.commit()

    def execute(self, sql: str, params: tuple | dict = ()) -> None:
        with self._lock:
            self._conn.execute(sql, params)
            self._conn.commit()

    def executemany(self, sql: str, seq: list[tuple]) -> None:
        with self._lock:
            self._conn.executemany(sql, seq)
            self._conn.commit()

    def query_all(self, sql: str, params: tuple | dict = ()) -> list[sqlite3.Row]:
        with self._lock:
            return list(self._conn.execute(sql, params).fetchall())

    def query_one(self, sql: str, params: tuple | dict = ()) -> sqlite3.Row | None:
        with self._lock:
            return self._conn.execute(sql, params).fetchone()

    def close(self) -> None:
        with self._lock:
            self._conn.close()
