import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { JsonBlock } from '../components/JsonBlock'
import { formatMs, formatNumber } from '../format'
import type { Trace } from '../types'

export function TraceDetailPage() {
  const { traceId = '' } = useParams()
  const [trace, setTrace] = useState<Trace | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .getTrace(traceId)
      .then(setTrace)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [traceId])

  if (error) return <p className="error">Failed to load trace: {error}</p>
  if (!trace) return <p>Loading trace…</p>

  const evaluation = trace.evaluation

  return (
    <section>
      <p>
        <Link to={`/experiments/${trace.experiment_id}`}>← back to experiment</Link>
      </p>
      <h1>
        Case <code>{trace.case_id}</code>{' '}
        {evaluation ? (
          <span className={evaluation.passed ? 'ok' : 'bad'}>
            {evaluation.passed ? 'PASS' : 'FAIL'}
          </span>
        ) : (
          <span className="bad">ERROR</span>
        )}
      </h1>
      <p className="muted">
        model <code>{trace.model_id}</code> · run <code>{trace.run_id.slice(0, 8)}…</code> ·{' '}
        {new Date(trace.created_at).toLocaleString()}
      </p>

      <div className="section">
        <h2>Input</h2>
        <p>{trace.case_input || <span className="muted">(not recorded)</span>}</p>
        <h2>Expected</h2>
        <JsonBlock value={trace.case_expected} />
      </div>

      <div className="section">
        <h2>Model output</h2>
        <pre className="output">{trace.response_text ?? '(no output — execution error)'}</pre>
        {trace.parsed_output !== null && (
          <>
            <h3>Parsed</h3>
            <JsonBlock value={trace.parsed_output} />
          </>
        )}
      </div>

      <div className="section">
        <h2>Metrics</h2>
        <table className="metrics">
          <tbody>
            <tr>
              <th>Total latency</th>
              <td>{formatMs(trace.performance.total_latency_ms)}</td>
              <th>TTFT</th>
              <td>{formatMs(trace.performance.ttft_ms)}</td>
            </tr>
            <tr>
              <th>Input tokens</th>
              <td>{formatNumber(trace.performance.input_tokens, 0)}</td>
              <th>Output tokens</th>
              <td>{formatNumber(trace.performance.output_tokens, 0)}</td>
            </tr>
            <tr>
              <th>Tokens/s</th>
              <td>{formatNumber(trace.performance.tokens_per_second)}</td>
              <th>Peak memory</th>
              <td>{formatNumber(trace.performance.peak_memory_mb, 0)} MB</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="section">
        <h2>Evaluation</h2>
        {evaluation ? (
          <>
            <p>
              score <strong>{formatNumber(evaluation.score, 3)}</strong> ·{' '}
              {evaluation.error_category && (
                <span className="bad">category {evaluation.error_category} · </span>
              )}
              {evaluation.detail}
            </p>
            <JsonBlock value={evaluation.metrics} />
          </>
        ) : (
          <p className="muted">No evaluation (execution error before evaluation).</p>
        )}
      </div>

      <div className="section">
        <h2>Error</h2>
        {trace.error_category || trace.error_message ? (
          <p className="bad">
            {trace.error_category}
            {trace.error_category && trace.error_message ? ': ' : ''}
            {trace.error_message}
          </p>
        ) : (
          <p className="ok">none</p>
        )}
      </div>

      <div className="section">
        <h2>Request</h2>
        <JsonBlock value={trace.request} />
      </div>
    </section>
  )
}
