import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { SemanticBenchmarkTable } from '../components/SemanticBenchmarkTable'
import { formatMs, formatNumber, formatPercent } from '../format'
import type { Experiment, ModelBenchmark } from '../types'

export function ComparePage() {
  const [experiments, setExperiments] = useState<Experiment[] | null>(null)
  const [selected, setSelected] = useState<string>('')
  const [benchmark, setBenchmark] = useState<ModelBenchmark[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .listExperiments()
      .then((list) => {
        setExperiments(list)
        const first = list[0]
        if (first) setSelected(first.id)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  useEffect(() => {
    if (!selected) return
    setBenchmark(null)
    api
      .getBenchmark(selected)
      .then(setBenchmark)
      .catch(() => {
        // An experiment without runs has no benchmark yet — not an error worth a banner.
        setBenchmark([])
      })
  }, [selected])

  if (error) return <p className="error">{error}</p>
  if (!experiments) return <p>Loading…</p>
  if (experiments.length === 0) {
    return (
      <section>
        <h1>Compare</h1>
        <p className="muted">
          No experiments yet — <Link to="/experiments">create one</Link> first.
        </p>
      </section>
    )
  }

  return (
    <section>
      <h1>Compare models</h1>
      <label>
        Experiment
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          {experiments.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} ({e.config.model_ids.length} models)
            </option>
          ))}
        </select>
      </label>

      {benchmark === null ? (
        <p>Loading benchmark…</p>
      ) : benchmark.length === 0 ? (
        <p className="muted">
          This experiment has no completed runs yet — run it from{' '}
          <Link to={`/experiments/${selected}`}>the experiment page</Link>.
        </p>
      ) : (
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
      )}
      {benchmark !== null && benchmark.length > 0 && (
        <>
          <h2>Semantic quality (vs golden answer)</h2>
          <SemanticBenchmarkTable benchmark={benchmark} />
        </>
      )}
      <p className="muted">
        N/A means the metric could not be computed for this evaluator/runtime — values are
        never estimated. Failure cases: open the{' '}
        <Link to={`/experiments/${selected}`}>experiment</Link> and inspect traces by error
        category.
      </p>
    </section>
  )
}
