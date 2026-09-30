import type {
  ChatResponse,
  Dataset,
  Experiment,
  ModelBenchmark,
  ModelDefinition,
  RouterRequestRecord,
  RouterResponse,
  Run,
  Trace,
} from './types'

const BASE = '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: unknown }
    const detail = typeof body.detail === 'string' ? body.detail : `HTTP ${response.status}`
    throw new Error(detail)
  }
  return response.json() as Promise<T>
}

export interface GenerateBody {
  prompt?: string
  max_tokens?: number
  temperature?: number
  top_p?: number
  seed?: number
}

export interface CreateExperimentBody {
  name: string
  description?: string
  model_ids: string[]
  dataset_id: string
  dataset_version?: string | null
  prompt_template_id: string
  evaluator_id: string
  evaluator_config?: Record<string, unknown>
  max_tokens?: number
  temperature?: number
}

export const api = {
  // models
  listModels: () => request<ModelDefinition[]>('/models'),
  getModel: (id: string) => request<ModelDefinition>(`/models/${id}`),
  generate: (id: string, body: GenerateBody) =>
    request<ChatResponse>(`/models/${id}/generate`, { method: 'POST', body: JSON.stringify(body) }),

  // router serving
  routeQuestion: (input: string) =>
    request<RouterResponse>('/router/route', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  routeBatch: (inputs: string[]) =>
    request<{ results: RouterResponse[]; total_latency_ms: number }>('/router/route/batch', {
      method: 'POST',
      body: JSON.stringify({ inputs }),
    }),
  listRouterRequests: (limit = 10) =>
    request<{ requests: RouterRequestRecord[] }>(`/router/requests?limit=${limit}`),

  // datasets
  listDatasets: () => request<Dataset[]>('/datasets'),
  getDataset: (id: string, version?: string) =>
    request<Dataset>(`/datasets/${id}${version ? `?version=${encodeURIComponent(version)}` : ''}`),

  // experiments & runs
  listExperiments: () => request<Experiment[]>('/experiments'),
  getExperiment: (id: string) => request<Experiment>(`/experiments/${id}`),
  createExperiment: (body: CreateExperimentBody) =>
    request<Experiment>('/experiments', { method: 'POST', body: JSON.stringify(body) }),
  runExperiment: (id: string) =>
    request<Run[]>(`/experiments/${id}/run`, { method: 'POST' }),
  listRuns: (experimentId: string) => request<Run[]>(`/experiments/${experimentId}/runs`),

  // results
  getBenchmark: (experimentId: string) =>
    request<ModelBenchmark[]>(`/experiments/${experimentId}/benchmark`),
  listTraces: (experimentId: string, runId?: string) =>
    request<Trace[]>(
      `/experiments/${experimentId}/traces${runId ? `?run_id=${encodeURIComponent(runId)}` : ''}`,
    ),
  getTrace: (traceId: string) => request<Trace>(`/traces/${traceId}`),
}

