import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { SemanticBenchmarkTable } from '../components/SemanticBenchmarkTable'
import { formatMs, formatNumber, formatPercent } from '../format'
import type { Experiment, ModelBenchmark, Run, Trace } from '../types'

export function ExperimentDetailPage() {
  const { experimentId = '' } = useParams()
  const [experiment, setExperiment] = useState<Experiment | null>(null)
  const [runs, setRuns] = useState<Run[]>([])
  const [benchmark, setBenchmark] = useState<ModelBenchmark[] | null>(null)
  const [traces, setTraces] = useState<Trace[]>([])
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const pollRef = useRef<number | null>(null)

  const refetch = useCallback(async () => {
    const runList = await api.listRuns(experimentId)
    setRuns(runList)
    const finished = runList.length > 0 && runList.every((r) => r.status === 'COMPLETED' || r.status === 'FAILED')
    if (finished) {
      setBenchmark(await api.getBenchmark(experimentId))
      setTraces(await api.listTraces(experimentId))
    }
    return finished
  }, [experimentId])

  useEffect(() => {
    api
      .getExperiment(experimentId)
      .then(setExperiment)
      .then(refetch)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [experimentId, refetch])

  // Poll while a run is in flight.
  useEffect(() => {
    const pending = runs.some((r) => r.status === 'PENDING' || r.status === 'RUNNING')
    if (!pending) return
    pollRef.current = window.setInterval(() => {
      refetch().catch(() => undefined)
    }, 2000)
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current)
    }
  }, [runs, refetch])

  async function startRun() {
    setStarting(true)
    setError(null)
    try {
      await api.runExperiment(experimentId)
      await refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setStarting(false)
    }
  }

  if (error && !experiment) return <p className="error">{error}</p>
  if (!experiment) return <p>Loading experiment…</p>

  const pending = runs.some((r) => r.status === 'PENDING' || r.status === 'RUNNING')

  return (
    <section>
      <h1>{experiment.name}</h1>
      <p className="muted">
        <code>{experiment.id}</code> · dataset <code>{experiment.config.dataset_id}</code> ·
        prompt <code>{experiment.config.prompt_template_id}</code> · evaluator{' '}
        <code>{experiment.config.evaluator_id}</code> · {experiment.config.generation.max_tokens}{' '}
        max tokens @ temp {experiment.config.generation.temperature}
      </p>
      {error && <p className="error">{error}</p>}

      <div className="row" style={{ marginBottom: 8 }}>
        <button className="primary" onClick={startRun} disabled={starting || pending}>
          {pending ? 'Running…' : runs.length > 0 ? 'Re-run (new runs)' : 'Run experiment'}
        </button>
        {pending && <span className="muted">polling every 2s…</span>}
      </div>

      <h2>Runs</h2>
      <table className="list">
        <thead>
          <tr>
            <th>Model</th>
            <th>Status</th>
            <th>Started</th>
            <th>Finished</th>
            <th>Error</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id}>
              <td>
                <code>{r.model_id}</code>
              </td>
              <td className={r.status === 'COMPLETED' ? 'ok' : r.status === 'FAILED' ? 'bad' : ''}>
                {r.status}
              </td>
              <td>{r.started_at ? new Date(r.started_at).toLocaleTimeString() : '—'}</td>
              <td>{r.finished_at ? new Date(r.finished_at).toLocaleTimeString() : '—'}</td>
              <td className="bad">{r.error_message ?? ''}</td>
            </tr>
          ))}
          {runs.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                No runs yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <h2>Benchmark</h2>
      {benchmark === null ? (
        <p className="muted">Available after a completed run.</p>
      ) : (
        <>
          <table className="list">
            <thead>
              <tr>
                <th>Model</th>
                <th>Cases</th>
                <th>Pass</th>
                <th>Fail</th>
                <th>JSON valid</th>
                <th>Schema</th>
                <th>Pass Rate</th>
                <th>P50</th>
                <th>P95</th>
                <th>Avg</th>
                <th>Tok/s</th>
              </tr>
            </thead>
            <tbody>
              {benchmark.map((b) => (
                <tr key={b.model_id}>
                  <td>
                    <code>{b.model_id}</code>
                  </td>
                  <td>{b.case_count}</td>
                  <td className="ok">{b.success_count}</td>
                  <td className={b.failure_count > 0 ? 'bad' : ''}>{b.failure_count}</td>
                  <td>{formatPercent(b.json_valid_rate)}</td>
                  <td>{formatPercent(b.schema_compliance_rate)}</td>
                  <td>{formatPercent(b.accuracy)}</td>
                  <td>{formatMs(b.p50_latency_ms)}</td>
                  <td>{formatMs(b.p95_latency_ms)}</td>
                  <td>{formatMs(b.avg_latency_ms)}</td>
                  <td>{formatNumber(b.avg_tokens_per_second)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Semantic quality (vs golden answer)</h3>
          <SemanticBenchmarkTable benchmark={benchmark} />
        </>
      )}

      <h2>Traces</h2>
      {traces.length === 0 ? (
        <p className="muted">No traces yet.</p>
      ) : (
        <table className="list">
          <thead>
            <tr>
              <th>Case</th>
              <th>Model</th>
              <th>Passed</th>
              <th>Score</th>
              <th>Error</th>
              <th>Latency</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {traces.map((t) => (
              <tr key={t.id}>
                <td>
                  <code>{t.case_id}</code>
                </td>
                <td>
                  <code>{t.model_id}</code>
                </td>
                <td>
                  {t.evaluation ? (
                    <span className={t.evaluation.passed ? 'ok' : 'bad'}>
                      {t.evaluation.passed ? 'PASS' : 'FAIL'}
                    </span>
                  ) : (
                    <span className="bad">ERROR</span>
                  )}
                </td>
                <td>{formatNumber(t.evaluation?.score, 2)}</td>
                <td className="bad" style={{ maxWidth: 260 }}>
                  {t.error_category ?? ''}
                  {t.error_category && t.error_message ? ': ' : ''}
                  {t.error_message?.slice(0, 80)}
                </td>
                <td>{formatMs(t.performance.total_latency_ms)}</td>
                <td>
                  <Link to={`/traces/${t.id}`}>Inspect</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
