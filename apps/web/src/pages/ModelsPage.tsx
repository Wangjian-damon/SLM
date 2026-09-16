import { useEffect, useState } from 'react'
import { api, type GenerateBody } from '../api'
import { formatMs, formatNumber } from '../format'
import type { ChatResponse, ModelDefinition } from '../types'

function Playground({ model }: { model: ModelDefinition }) {
  const [prompt, setPrompt] = useState('Say "pong".')
  const [result, setResult] = useState<ChatResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setBusy(true)
    setError(null)
    setResult(null)
    const body: GenerateBody = { prompt, max_tokens: 128, temperature: 0 }
    try {
      const response = await api.generate(model.id, body)
      setResult(response)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const perf = result?.performance
  return (
    <div className="playground">
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} />
      <div className="row">
        <button onClick={run} disabled={busy || !prompt.trim()}>
          {busy ? 'Generating…' : 'Generate'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {result && (
        <>
          <pre className="output">{result.text || '(empty output)'}</pre>
          <table className="metrics">
            <tbody>
              <tr>
                <th>Total latency</th>
                <td>{formatMs(perf?.total_latency_ms)}</td>
                <th>TTFT</th>
                <td>{formatMs(perf?.ttft_ms)}</td>
              </tr>
              <tr>
                <th>Input tokens</th>
                <td>{formatNumber(perf?.input_tokens, 0)}</td>
                <th>Output tokens</th>
                <td>{formatNumber(perf?.output_tokens, 0)}</td>
              </tr>
              <tr>
                <th>Tokens/s</th>
                <td>{formatNumber(perf?.tokens_per_second)}</td>
                <th>Peak memory</th>
                <td>{formatNumber(perf?.peak_memory_mb, 0)} MB</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

export function ModelsPage() {
  const [models, setModels] = useState<ModelDefinition[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    api
      .listModels()
      .then(setModels)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  if (error) return <p className="error">Failed to load models: {error}</p>
  if (!models) return <p>Loading models…</p>

  return (
    <section>
      <h1>Models</h1>
      <p className="muted">Registered in config/models.yaml</p>
      <table className="list">
        <thead>
          <tr>
            <th>ID</th>
            <th>Name</th>
            <th>Params</th>
            <th>Quant</th>
            <th>Runtime</th>
            <th>Context</th>
            <th>Model path</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {models.map((model) => (
            <tr key={model.id}>
              <td>
                <code>{model.id}</code>
              </td>
              <td>{model.name}</td>
              <td>{model.parameter_count}</td>
              <td>{model.quantization ?? 'N/A'}</td>
              <td>{model.runtime}</td>
              <td>{model.context_length.toLocaleString()}</td>
              <td>
                <code>{model.model_path}</code>
              </td>
              <td>
                <button
                  onClick={() => setSelected(selected === model.id ? null : model.id)}
                  disabled={!model.enabled}
                >
                  {selected === model.id ? 'Close' : 'Test'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {selected && (
        <Playground model={models.find((m) => m.id === selected)!} />
      )}
    </section>
  )
}
