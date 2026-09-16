import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type CreateExperimentBody } from '../api'
import type { Dataset, Experiment, ModelDefinition } from '../types'

export function ExperimentsPage() {
  const navigate = useNavigate()
  const [experiments, setExperiments] = useState<Experiment[] | null>(null)
  const [models, setModels] = useState<ModelDefinition[]>([])
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  // create-form state
  const [name, setName] = useState('')
  const [selectedModels, setSelectedModels] = useState<string[]>([])
  const [datasetId, setDatasetId] = useState('')
  const [evaluatorId, setEvaluatorId] = useState('structured_output')
  const [promptTemplateId, setPromptTemplateId] = useState('semantic_router_v1')
  const [maxTokens, setMaxTokens] = useState(512)
  const [temperature, setTemperature] = useState(0)

  async function refresh() {
    setExperiments(await api.listExperiments())
  }

  useEffect(() => {
    Promise.all([api.listModels(), api.listDatasets(), refresh()])
      .then(([modelList, datasetList]) => {
        setModels(modelList)
        setDatasets(datasetList)
        const firstDataset = datasetList[0]
        if (firstDataset) setDatasetId(firstDataset.id)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  function toggleModel(id: string) {
    setSelectedModels((current) =>
      current.includes(id) ? current.filter((m) => m !== id) : [...current, id],
    )
  }

  async function submit() {
    setError(null)
    const body: CreateExperimentBody = {
      name: name || `experiment-${Date.now()}`,
      model_ids: selectedModels,
      dataset_id: datasetId,
      prompt_template_id: promptTemplateId,
      evaluator_id: evaluatorId,
      max_tokens: maxTokens,
      temperature,
    }
    if (selectedModels.length === 0) {
      setError('select at least one model')
      return
    }
    setCreating(true)
    try {
      const created = await api.createExperiment(body)
      navigate(`/experiments/${created.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setCreating(false)
    }
  }

  return (
    <section>
      <h1>Experiments</h1>
      <p className="muted">Model + Dataset + Prompt + Params + Evaluator</p>

      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ marginTop: 0 }}>New experiment</h2>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="optional" />
        </label>
        <label>
          Models (1 dataset × N models)
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {models.map((m) => (
              <label key={m.id} style={{ width: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto', marginBottom: 0 }}
                  checked={selectedModels.includes(m.id)}
                  onChange={() => toggleModel(m.id)}
                />
                {m.name}
              </label>
            ))}
          </div>
        </label>
        <label>
          Dataset
          <select value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.case_count} cases{d.synthetic ? ', synthetic' : ''})
              </option>
            ))}
          </select>
        </label>
        <label>
          Evaluator
          <select value={evaluatorId} onChange={(e) => setEvaluatorId(e.target.value)}>
            <option value="structured_output">structured_output</option>
            <option value="classification">classification</option>
          </select>
        </label>
        <label>
          Prompt template
          <select
            value={promptTemplateId}
            onChange={(e) => setPromptTemplateId(e.target.value)}
          >
            <option value="semantic_router_v1">semantic_router_v1</option>
          </select>
        </label>
        <div className="row">
          <label style={{ width: 160 }}>
            Max tokens
            <input
              type="number"
              value={maxTokens}
              onChange={(e) => setMaxTokens(Number(e.target.value))}
            />
          </label>
          <label style={{ width: 160 }}>
            Temperature
            <input
              type="number"
              step="0.1"
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </label>
          <button className="primary" onClick={submit} disabled={creating}>
            {creating ? 'Creating…' : 'Create experiment'}
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}

      <h2>Existing experiments</h2>
      {experiments === null ? (
        <p>Loading…</p>
      ) : experiments.length === 0 ? (
        <p className="muted">None yet — create one above.</p>
      ) : (
        <table className="list">
          <thead>
            <tr>
              <th>ID</th>
              <th>Name</th>
              <th>Models</th>
              <th>Dataset</th>
              <th>Evaluator</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {experiments.map((e) => (
              <tr key={e.id}>
                <td>
                  <Link to={`/experiments/${e.id}`}>
                    <code>{e.id.slice(0, 8)}…</code>
                  </Link>
                </td>
                <td>{e.name}</td>
                <td>{e.config.model_ids.join(', ')}</td>
                <td>
                  <code>{e.config.dataset_id}</code>
                </td>
                <td>{e.config.evaluator_id}</td>
                <td>{new Date(e.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
