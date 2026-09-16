import pytest
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.core.domain import (
    EvaluationResult,
    Experiment,
    ExperimentConfig,
    PerformanceMetrics,
    Run,
    Trace,
)
from slm_lab.core.errors import ErrorCategory, NotFoundError


def _config() -> ExperimentConfig:
    return ExperimentConfig(
        model_ids=["m1"],
        dataset_id="ds1",
        dataset_version="v1",
        prompt_template_id="tpl_v1",
        evaluator_id="structured_output",
        generation={"max_tokens": 128, "temperature": 0.1},  # type: ignore[arg-type]
    )


def _experiment() -> Experiment:
    return Experiment(name="exp-a", config=_config())


@pytest.fixture()
def db(tmp_path):  # type: ignore[no-untyped-def]
    database = Database(tmp_path / "test.db")
    yield database
    database.close()


@pytest.fixture()
def repos(db):  # type: ignore[no-untyped-def]
    return (
        SqliteExperimentRepository(db),
        SqliteRunRepository(db),
        SqliteTraceRepository(db),
    )


def _experiment_with_run(
    exp_repo: SqliteExperimentRepository, run_repo: SqliteRunRepository
) -> tuple[Experiment, Run]:
    experiment = exp_repo.create(_experiment())
    run = run_repo.create(
        Run(experiment_id=experiment.id, model_id="m1", config_snapshot=_config())
    )
    return experiment, run


class TestExperimentRepository:
    def test_roundtrip(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, _, _ = repos
        experiment = _experiment()
        exp_repo.create(experiment)
        loaded = exp_repo.get(experiment.id)
        assert loaded.name == "exp-a"
        assert loaded.config.model_ids == ["m1"]
        assert loaded.config.generation.max_tokens == 128
        assert loaded.created_at == experiment.created_at

    def test_get_missing_raises(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, _, _ = repos
        with pytest.raises(NotFoundError):
            exp_repo.get("missing")

    def test_list_returns_newest_first(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, _, _ = repos
        e1 = exp_repo.create(_experiment())
        e2 = exp_repo.create(_experiment())
        listed = exp_repo.list_experiments()
        assert {e.id for e in listed} == {e1.id, e2.id}


class TestRunRepository:
    def _run(self, experiment_id: str) -> Run:
        return Run(experiment_id=experiment_id, model_id="m1", config_snapshot=_config())

    def test_lifecycle(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, run_repo, _ = repos
        experiment = exp_repo.create(_experiment())
        run = run_repo.create(self._run(experiment.id))
        run.mark_running()
        run_repo.update(run)
        run.mark_completed()
        run_repo.update(run)
        loaded = run_repo.get(run.id)
        assert loaded.status == "COMPLETED"
        assert loaded.started_at is not None
        assert loaded.finished_at is not None

    def test_update_missing_raises(self, repos) -> None:  # type: ignore[no-untyped-def]
        _, run_repo, _ = repos
        run = self._run("nonexistent-exp")
        with pytest.raises(NotFoundError):
            run_repo.update(run)

    def test_list_for_experiment(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, run_repo, _ = repos
        experiment = exp_repo.create(_experiment())
        r1 = run_repo.create(self._run(experiment.id))
        r2 = run_repo.create(self._run(experiment.id))
        assert {r.id for r in run_repo.list_for_experiment(experiment.id)} == {r1.id, r2.id}


class TestTraceRepository:
    def test_roundtrip_with_evaluation_and_error(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, run_repo, trace_repo = repos
        experiment, run = _experiment_with_run(exp_repo, run_repo)
        trace = Trace(
            experiment_id=experiment.id,
            run_id=run.id,
            model_id="m1",
            case_id="c1",
            request={"messages": [{"role": "user", "content": "hi"}]},
            response_text='{"intent": "x"}',
            parsed_output={"intent": "x"},
            performance=PerformanceMetrics(
                total_latency_ms=120.5, ttft_ms=30.1, input_tokens=10, output_tokens=20
            ),
            evaluation=EvaluationResult(
                score=1.0, passed=True, metrics={"json_valid": 1.0}
            ),
        )
        trace_repo.add(trace)
        loaded = trace_repo.get(trace.id)
        assert loaded.parsed_output == {"intent": "x"}
        assert loaded.evaluation is not None
        assert loaded.evaluation.score == 1.0
        assert loaded.performance.ttft_ms == 30.1

    def test_error_trace_roundtrip(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, run_repo, trace_repo = repos
        experiment, run = _experiment_with_run(exp_repo, run_repo)
        trace_repo.add(
            Trace(
                experiment_id=experiment.id,
                run_id=run.id,
                model_id="m1",
                case_id="c2",
                request={"messages": []},
                response_text="not json",
                evaluation=EvaluationResult(
                    score=0.0,
                    passed=False,
                    error_category=ErrorCategory.INVALID_JSON,
                    detail="unparseable",
                ),
                error_category=ErrorCategory.INVALID_JSON,
                error_message="unparseable",
            )
        )
        traces = trace_repo.list_for_run(run.id)
        assert len(traces) == 1
        assert traces[0].error_category == ErrorCategory.INVALID_JSON
        assert traces[0].parsed_output is None
        assert traces[0].evaluation is not None
        assert traces[0].evaluation.passed is False

    def test_list_for_experiment(self, repos) -> None:  # type: ignore[no-untyped-def]
        exp_repo, run_repo, trace_repo = repos
        experiment, run = _experiment_with_run(exp_repo, run_repo)
        for case_id in ("c1", "c2", "c3"):
            trace_repo.add(
                Trace(
                    experiment_id=experiment.id,
                    run_id=run.id,
                    model_id="m1",
                    case_id=case_id,
                    request={},
                )
            )
        assert len(trace_repo.list_for_experiment(experiment.id)) == 3
