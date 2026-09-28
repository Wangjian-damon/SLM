from pathlib import Path

import pytest
from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.core.domain import (
    Dataset,
    DatasetCase,
    Experiment,
    ExperimentConfig,
    GenerationParams,
    RunStatus,
)
from slm_lab.core.errors import ErrorCategory, LabError
from slm_lab.core.experiments.runner import ExperimentRunner, categorize_exception
from slm_lab.evaluators import build_default_registry

from tests.fakes import FakePool, FakePromptRenderer, FakeProvider, fake_model_def


def _dataset() -> Dataset:
    return Dataset(
        id="ds-runner",
        name="Runner DS",
        version="v1",
        task_type="semantic_routing",
        cases=[
            DatasetCase(id="c1", input="q1", expected={"intent": "a"}),
            DatasetCase(id="c2", input="q2", expected={"intent": "b"}),
            DatasetCase(id="c3", input="q3", expected={"intent": "a"}),
        ],
    )


def _experiment(model_ids: list[str], **generation: object) -> Experiment:
    return Experiment(
        name="runner-exp",
        config=ExperimentConfig(
            model_ids=model_ids,
            dataset_id="ds-runner",
            dataset_version="v1",
            prompt_template_id="tpl_test",
            evaluator_id="classification",
            evaluator_config={"label_field": "intent"},
            generation=GenerationParams(**generation),  # type: ignore[arg-type]
        ),
    )


@pytest.fixture()
def ctx(tmp_path: Path):  # type: ignore[no-untyped-def]
    db = Database(tmp_path / "test.db")
    dataset_repo = DatasetFileRepository(tmp_path / "datasets")
    dataset_repo.save(_dataset())
    experiment_repo = SqliteExperimentRepository(db)
    run_repo = SqliteRunRepository(db)
    trace_repo = SqliteTraceRepository(db)

    def build(providers: list[FakeProvider]) -> tuple[ExperimentRunner, object]:
        pool = FakePool(providers)
        runner = ExperimentRunner(
            registry=_FakeModelRegistry(),
            dataset_repo=dataset_repo,
            experiment_repo=experiment_repo,
            run_repo=run_repo,
            trace_repo=trace_repo,
            evaluator_registry=build_default_registry(),
            providers=pool,
            prompt_renderer=FakePromptRenderer(),
        )
        return runner, (experiment_repo, run_repo, trace_repo)

    yield build
    db.close()


class _FakeModelRegistry:
    def list_models(self, include_disabled: bool = False) -> list:  # type: ignore[type-arg]
        return [fake_model_def("m-fast"), fake_model_def("m-slow")]

    def get_model(self, model_id: str) -> object:
        for model in self.list_models():
            if model.id == model_id:  # type: ignore[attr-defined]
                return model
        raise LabError(ErrorCategory.UNKNOWN, f"model not found: {model_id}")



class TestExperimentRunner:
    async def test_happy_path_two_models(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-fast", "m-slow"])
        runner, (experiment_repo, run_repo, trace_repo) = ctx(
            [
                FakeProvider(
                    fake_model_def("m-fast"),
                    texts=['{"intent": "a"}', '{"intent": "b"}', '{"intent": "a"}'],
                ),
                FakeProvider(fake_model_def("m-slow"), text='{"intent": "b"}'),
            ]
        )
        experiment_repo.create(experiment)
        runs = await runner.run_experiment(experiment.id)
        assert len(runs) == 2
        assert all(run.status == RunStatus.COMPLETED for run in runs)
        # Reproducibility: each run snapshot has exactly its own model.
        assert [run.model_id for run in runs] == ["m-fast", "m-slow"]
        assert runs[0].config_snapshot.model_ids == ["m-fast"]

        traces = trace_repo.list_for_experiment(experiment.id)
        assert len(traces) == 6  # 3 cases x 2 models
        fast_traces = trace_repo.list_for_run(runs[0].id)
        assert len(fast_traces) == 3
        assert all(t.evaluation is not None and t.evaluation.passed for t in fast_traces)
        slow_traces = trace_repo.list_for_run(runs[1].id)
        passed_slow = [t for t in slow_traces if t.evaluation and t.evaluation.passed]
        assert len(passed_slow) == 1  # only the case whose expected label is "b"
        # request payload carries rendered messages + generation params
        assert fast_traces[0].request["messages"][0]["role"] == "system"
        assert fast_traces[0].request["generation"]["max_tokens"] == 512
        assert fast_traces[0].performance.total_latency_ms == 1.5

    async def test_provider_exception_does_not_abort_run(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-fast"])
        runner, (experiment_repo, run_repo, trace_repo) = ctx(
            [
                FakeProvider(
                    fake_model_def("m-fast"),
                    fail_with=ValueError("model exploded"),
                ),
            ]
        )
        experiment_repo.create(experiment)
        runs = await runner.run_experiment(experiment.id)
        assert runs[0].status == RunStatus.COMPLETED
        traces = trace_repo.list_for_run(runs[0].id)
        assert all(t.error_category == ErrorCategory.UNKNOWN for t in traces)
        assert all(t.evaluation is None for t in traces)

    async def test_timeout_category(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-slow"], timeout_seconds=0.01)
        runner, (experiment_repo, run_repo, trace_repo) = ctx(
            [
                FakeProvider(fake_model_def("m-slow"), delay_seconds=0.5),
            ]
        )
        experiment_repo.create(experiment)
        runs = await runner.run_experiment(experiment.id)
        traces = trace_repo.list_for_run(runs[0].id)
        assert all(t.error_category == ErrorCategory.TIMEOUT for t in traces)

    async def test_model_load_failure_fails_run(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-fast"])
        runner, (experiment_repo, run_repo, trace_repo) = ctx(
            [FakeProvider(fake_model_def("m-fast"))]
        )
        # Replace pool with one whose get_loaded fails.
        class FailingPool(FakePool):
            async def get_loaded(self, model_id: str) -> FakeProvider:
                raise LabError(ErrorCategory.MODEL_ERROR, "cannot load weights")

        runner._providers = FailingPool([])  # type: ignore[assignment]
        experiment_repo.create(experiment)
        runs = await runner.run_experiment(experiment.id)
        assert runs[0].status == RunStatus.FAILED
        assert runs[0].error_category == "MODEL_ERROR"

    async def test_infrastructure_failure_marks_run_failed_and_continues(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-fast", "m-slow"])
        runner, (experiment_repo, run_repo, trace_repo) = ctx(
            [
                FakeProvider(fake_model_def("m-fast"), text='{"intent": "a"}'),
                FakeProvider(fake_model_def("m-slow"), text='{"intent": "a"}'),
            ]
        )

        class FlakyTraceRepo:
            """Fails the first add() like a mid-run storage outage would."""

            def __init__(self) -> None:
                self._failed = False

            def add(self, trace: object) -> None:
                if not self._failed:
                    self._failed = True
                    raise RuntimeError("db exploded")
                trace_repo.add(trace)  # type: ignore[arg-type]

            def __getattr__(self, name: str) -> object:
                return getattr(trace_repo, name)

        runner._trace_repo = FlakyTraceRepo()  # type: ignore[assignment]
        experiment_repo.create(experiment)
        runs = await runner.run_experiment(experiment.id)

        # The affected run is attributed and finished, not stuck in RUNNING.
        assert runs[0].status == RunStatus.FAILED
        assert runs[0].error_category == "UNKNOWN"
        assert "db exploded" in (runs[0].error_message or "")
        # The failure is contained to its run: the second model still completes.
        assert runs[1].status == RunStatus.COMPLETED
        assert len(trace_repo.list_for_run(runs[1].id)) == 3

    async def test_invalid_json_marks_invalid_json_category(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-fast"])
        runner, (experiment_repo, run_repo, trace_repo) = ctx(
            [FakeProvider(fake_model_def("m-fast"), text="not json at all")]
        )
        experiment_repo.create(experiment)
        runs = await runner.run_experiment(experiment.id)
        traces = trace_repo.list_for_run(runs[0].id)
        assert all(t.error_category == ErrorCategory.INVALID_JSON for t in traces)
        assert all(t.response_text == "not json at all" for t in traces)
        assert all(t.evaluation is not None and not t.evaluation.passed for t in traces)

    async def test_release_all_called_after_run(self, ctx) -> None:  # type: ignore[no-untyped-def]
        experiment = _experiment(["m-fast"])
        provider = FakeProvider(fake_model_def("m-fast"), text='{"intent": "a"}')
        runner, (experiment_repo, _, _) = ctx([provider])
        experiment_repo.create(experiment)
        await runner.run_experiment(experiment.id)
        assert provider.unload_count == 1  # released via pool.release_all()


class TestCategorizeException:
    def test_timeout(self) -> None:
        assert categorize_exception(TimeoutError()) == ErrorCategory.TIMEOUT

    def test_not_implemented_is_model_error(self) -> None:
        assert categorize_exception(NotImplementedError("x")) == ErrorCategory.MODEL_ERROR

    def test_lab_error_keeps_category(self) -> None:
        assert categorize_exception(LabError(ErrorCategory.TIMEOUT, "x")) == ErrorCategory.TIMEOUT

    def test_unknown(self) -> None:
        assert categorize_exception(Exception("x")) == ErrorCategory.UNKNOWN
