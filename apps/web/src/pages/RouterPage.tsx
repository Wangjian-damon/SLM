import { useEffect, useState } from 'react'
import { api } from '../api'
import { formatMs } from '../format'
import type { RouterRequestRecord, RouterResponse } from '../types'

const CONFIDENCE_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'intent', label: 'Intent' },
  { key: 'domain', label: 'Domain' },
  { key: 'stage', label: 'Stage' },
]

function ConfidenceBars({ label, probabilities }: { label: string; probabilities: Record<string, number> }) {
  const entries = Object.entries(probabilities).sort((a, b) => b[1] - a[1])
  return (
    <div className="router-confidence-field">
      <div className="router-confidence-label">{label}</div>
      {entries.map(([option, probability]) => (
        <div key={option} className="router-bar-row">
          <span className="router-bar-name">{option}</span>
          <span className="router-bar-track">
            <span className="router-bar-fill" style={{ width: `${Math.max(probability * 100, 1)}%` }} />
          </span>
          <span className="router-bar-value">{(probability * 100).toFixed(1)}%</span>
        </div>
      ))}
    </div>
  )
}

export function RouterPage() {
  const [input, setInput] = useState('')
  const [result, setResult] = useState<RouterResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [recent, setRecent] = useState<RouterRequestRecord[]>([])

  async function loadRecent() {
    try {
      setRecent((await api.listRouterRequests(10)).requests)
    } catch {
      // collection may be disabled; the page works without it
    }
  }

  useEffect(() => {
    void loadRecent()
  }, [])

  async function run() {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult(await api.routeQuestion(input.trim()))
      await loadRecent()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const decision = result?.decision
  return (
    <div>
      <h1>Router</h1>
      <p className="muted">
        Hybrid semantic router: direct logit readout for intent / domain / stage /
        primary tool, focused generation for entities. Confidence is temperature-calibrated
        per field.
      </p>
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        rows={2}
        placeholder="输入业务问题，例如：帮我看一下 Acme 公司本季度的回款金额是多少。"
      />
      <div className="row">
        <button onClick={run} disabled={busy || !input.trim()}>
          {busy ? 'Routing…' : 'Route'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {result && decision && (
        <>
          <h2>Decision</h2>
          <div className="router-decision">
            <div className="router-chip">
              <span className="router-chip-label">intent</span>
              <span className="router-chip-value">{decision.intent ?? '—'}</span>
            </div>
            <div className="router-chip">
              <span className="router-chip-label">domain</span>
              <span className="router-chip-value">{decision.domain ?? '—'}</span>
            </div>
            <div className="router-chip">
              <span className="router-chip-label">stage</span>
              <span className="router-chip-value">{decision.stage ?? '—'}</span>
            </div>
          </div>
          <h2>Entities</h2>
          {Object.keys(decision.entities ?? {}).length > 0 ? (
            <div className="router-decision">
              {Object.entries(decision.entities ?? {}).map(([key, value]) => (
                <div key={key} className="router-chip">
                  <span className="router-chip-label">{key}</span>
                  <span className="router-chip-value">{value}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">none extracted</p>
          )}
          <h2>Confidence (calibrated)</h2>
          {CONFIDENCE_FIELDS.map(({ key, label }) =>
            result.confidence[key] ? (
              <ConfidenceBars key={key} label={label} probabilities={result.confidence[key]} />
            ) : null,
          )}
          {result.confidence['candidate_tools'] && (
            <ConfidenceBars
              label="Primary tool (saturated ~1.0)"
              probabilities={result.confidence['candidate_tools']}
            />
          )}
          <h2>Run</h2>
          <table className="metrics">
            <tbody>
              <tr>
                <th>Latency</th>
                <td>{formatMs(result.latency_ms)}</td>
                <th>Model</th>
                <td>{result.model_id}</td>
              </tr>
            </tbody>
          </table>
          {(result.stage_errors.length > 0 || result.log_error) && (
            <div>
              <h2>Errors</h2>
              {result.stage_errors.map((message) => (
                <p key={message} className="error">
                  {message}
                </p>
              ))}
              {result.log_error && <p className="error">{result.log_error}</p>}
            </div>
          )}
        </>
      )}
      <h2>Recent requests</h2>
      {recent.length === 0 ? (
        <p className="muted">no traffic collected yet (log_requests disabled or empty)</p>
      ) : (
        <table className="list">
          <thead>
            <tr>
              <th>Time</th>
              <th>Input</th>
              <th>Intent</th>
              <th>Latency</th>
              <th>Errors</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((record) => (
              <tr key={record.id}>
                <td>{record.created_at.slice(11, 19)}</td>
                <td>{record.input}</td>
                <td>{String((record.decision as { intent?: string }).intent ?? '—')}</td>
                <td>{formatMs(record.latency_ms)}</td>
                <td>{record.stage_errors.length > 0 ? `${record.stage_errors.length}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
