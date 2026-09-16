import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { JsonBlock } from '../components/JsonBlock'
import type { Dataset, DatasetCase } from '../types'

function CaseTable({ cases }: { cases: DatasetCase[] }) {
  return (
    <table className="list">
      <thead>
        <tr>
          <th>Case ID</th>
          <th>Input</th>
          <th>Expected</th>
          <th>Tags</th>
        </tr>
      </thead>
      <tbody>
        {cases.map((c) => (
          <tr key={c.id}>
            <td>
              <code>{c.id}</code>
            </td>
            <td style={{ maxWidth: 320 }}>{c.input}</td>
            <td style={{ maxWidth: 380 }}>
              <JsonBlock value={c.expected} />
            </td>
            <td>
              {c.tags.map((t) => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function DatasetsPage() {
  const [datasets, setDatasets] = useState<Dataset[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Dataset | null>(null)

  useEffect(() => {
    api
      .listDatasets()
      .then(setDatasets)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [])

  useEffect(() => {
    if (!openId) {
      setDetail(null)
      return
    }
    api
      .getDataset(openId)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [openId])

  if (error) return <p className="error">Failed to load datasets: {error}</p>
  if (!datasets) return <p>Loading datasets…</p>

  return (
    <section>
      <h1>Datasets</h1>
      <p className="muted">Versioned JSON assets under data/datasets/</p>
      <table className="list">
        <thead>
          <tr>
            <th>ID</th>
            <th>Name</th>
            <th>Version</th>
            <th>Task type</th>
            <th>Cases</th>
            <th>Flags</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {datasets.map((d) => (
            <tr key={d.id}>
              <td>
                <code>{d.id}</code>
              </td>
              <td>{d.name}</td>
              <td>{d.version}</td>
              <td>{d.task_type}</td>
              <td>{d.case_count}</td>
              <td>
                {d.synthetic && <span className="tag synthetic">synthetic</span>}
              </td>
              <td>
                <Link to="#" onClick={() => setOpenId(openId === d.id ? null : d.id)}>
                  {openId === d.id ? 'Hide cases' : 'View cases'}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {detail && (
        <div className="section">
          <h2>
            Cases — {detail.id} @ {detail.version}
          </h2>
          {detail.description && <p className="muted">{detail.description}</p>}
          <CaseTable cases={detail.cases} />
        </div>
      )}
    </section>
  )
}
