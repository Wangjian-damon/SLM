export interface PerformanceMetrics {
  total_latency_ms: number | null
  ttft_ms: number | null
  input_tokens: number | null
  output_tokens: number | null
  tokens_per_second: number | null
  peak_memory_mb: number | null
}

export interface ChatResponse {
  text: string
  performance: PerformanceMetrics
}

export interface ModelDefinition {
  id: string
  name: string
  family: string
  parameter_count: string
  quantization: string | null
  runtime: string
  capabilities: string[]
  context_length: number
  model_path: string
  endpoint: string | null
  version: string | null
  enabled: boolean
}

export interface DatasetCase {
  id: string
  input: string
  expected: Record<string, unknown>
  metadata: Record<string, unknown>
  tags: string[]
}

export interface Dataset {
  id: string
  name: string
  version: string
  task_type: string
  description: string
  synthetic: boolean
  cases: DatasetCase[]
  tags: string[]
  /** Present on list/detail API responses; absent on raw case payloads. */
  case_count?: number
}

export interface GenerationParams {
  max_tokens: number
  temperature: number
  top_p: number
  seed: number | null
}

export interface ExperimentConfig {
  model_ids: string[]
  dataset_id: string
  dataset_version: string | null
  prompt_template_id: string
  evaluator_id: string
  evaluator_config: Record<string, unknown>
  generation: GenerationParams
}

export interface Experiment {
  id: string
  name: string
  description: string
  config: ExperimentConfig
  created_at: string
}

export type RunStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED'

export interface Run {
  id: string
  experiment_id: string
  model_id: string
  status: RunStatus
  started_at: string | null
  finished_at: string | null
  error_category: string | null
  error_message: string | null
}

export interface EvaluationResult {
  score: number | null
  passed: boolean
  metrics: Record<string, number | null>
  error_category: string | null
  detail: string
}

export interface Trace {
  id: string
  experiment_id: string
  run_id: string
  model_id: string
  case_id: string
  case_input: string
  case_expected: Record<string, unknown>
  request: Record<string, unknown>
  response_text: string | null
  parsed_output: unknown
  performance: PerformanceMetrics
  evaluation: EvaluationResult | null
  error_category: string | null
  error_message: string | null
  created_at: string
}

export interface ModelBenchmark {
  model_id: string
  case_count: number
  success_count: number
  failure_count: number
  json_valid_rate: number | null
  schema_compliance_rate: number | null
  accuracy: number | null
  intent_accuracy: number | null
  domain_accuracy: number | null
  stage_accuracy: number | null
  core_exact_match: number | null
  entity_f1: number | null
  tool_f1: number | null
  strict_semantic_accuracy: number | null
  p50_latency_ms: number | null
  p95_latency_ms: number | null
  avg_latency_ms: number | null
  avg_tokens_per_second: number | null
}

export interface RouterResponse {
  model_id: string
  decision: {
    intent?: string
    domain?: string
    stage?: string
    candidate_tools?: string[]
    entities?: Record<string, string>
  }
  confidence: Record<string, Record<string, number>>
  stage_errors: string[]
  latency_ms: number
  log_error?: string
}

export interface RouterRequestRecord {
  id: number
  created_at: string
  model_id: string
  input: string
  decision: Record<string, unknown>
  latency_ms: number
  stage_errors: string[]
}
