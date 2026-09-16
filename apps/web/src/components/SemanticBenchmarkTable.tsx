import { formatPercent } from '../format'
import type { ModelBenchmark } from '../types'

export function SemanticBenchmarkTable({ benchmark }: { benchmark: ModelBenchmark[] }) {
  const hasSemantic = benchmark.some((b) => b.strict_semantic_accuracy !== null)
  if (!hasSemantic) {
    return (
      <p className="muted">
        Semantic quality: N/A — this experiment's evaluator does not compare outputs
        against golden answers.
      </p>
    )
  }
  return (
    <table className="list">
      <thead>
        <tr>
          <th>Model</th>
          <th>Intent Acc</th>
          <th>Domain Acc</th>
          <th>Stage Acc</th>
          <th>Core EM</th>
          <th>Entity F1</th>
          <th>Tool F1</th>
          <th>Strict Semantic</th>
        </tr>
      </thead>
      <tbody>
        {benchmark.map((b) => (
          <tr key={b.model_id}>
            <td>
              <code>{b.model_id}</code>
            </td>
            <td>{formatPercent(b.intent_accuracy)}</td>
            <td>{formatPercent(b.domain_accuracy)}</td>
            <td>{formatPercent(b.stage_accuracy)}</td>
            <td>{formatPercent(b.core_exact_match)}</td>
            <td>{formatPercent(b.entity_f1)}</td>
            <td>{formatPercent(b.tool_f1)}</td>
            <td>{formatPercent(b.strict_semantic_accuracy)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
