import { runCanonicalCase } from "../runtime/run-canonical-case";
import type { CanonicalCase } from "../runtime/run-canonical-case";

/**
 * T15: Runtime Benchmark Harness (impl plan M15 / R03 D8).
 * Emits the format the future model benchmark reuses, so
 * "Golden IR -> Runtime" and "SLM -> IR -> Runtime" rows stay comparable.
 * The harness MAY use the clock (it is outside the deterministic runtime).
 */
export interface CaseRuntimeReport {
  caseId: string;
  runtimeSuccess: boolean;
  decisionCount: number;
  directTransitionCount: number;
  derivedTransitionCount: number;
  eventCount: number;
  runtimeLatencyMs: number;
  finalStateMatch: boolean;
  ruleCycleDetected: boolean;
}

export interface RuntimeReport {
  generatedAt: string;
  totalCases: number;
  passed: number;
  failed: number;
  cases: CaseRuntimeReport[];
}

export function buildRuntimeReport(cases: readonly CanonicalCase[]): RuntimeReport {
  const caseReports: CaseRuntimeReport[] = cases.map((c) => {
    const result = runCanonicalCase(c);
    return {
      caseId: c.id,
      runtimeSuccess: result.pass,
      decisionCount: result.result.decisions.length,
      directTransitionCount: result.result.directTransitions.length,
      derivedTransitionCount: result.result.derivedTransitions.length,
      eventCount: result.result.events.length,
      runtimeLatencyMs: Math.round(result.latencyMs * 1000) / 1000,
      finalStateMatch: result.failures.every((f) => !f.startsWith("finalState")),
      ruleCycleDetected: result.result.ruleCycleDetected,
    };
  });
  const passed = caseReports.filter((r) => r.runtimeSuccess).length;
  return {
    generatedAt: new Date().toISOString(),
    totalCases: caseReports.length,
    passed,
    failed: caseReports.length - passed,
    cases: caseReports,
  };
}

export function renderReportMarkdown(report: RuntimeReport): string {
  const lines: string[] = [
    "# Form Runtime Report (V0.1)",
    "",
    `- generated_at: ${report.generatedAt}`,
    `- result: ${report.passed}/${report.totalCases} canonical cases passed`,
    "",
    "| Case | Success | Decisions | Direct | Derived | Events | Latency (ms) | Final State Match | Rule Cycle |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const c of report.cases) {
    lines.push(
      `| ${c.caseId} | ${c.runtimeSuccess ? "PASS" : "FAIL"} | ${c.decisionCount} | ` +
        `${c.directTransitionCount} | ${c.derivedTransitionCount} | ${c.eventCount} | ` +
        `${c.runtimeLatencyMs} | ${c.finalStateMatch ? "MATCH" : "MISMATCH"} | ` +
        `${c.ruleCycleDetected ? "CYCLE" : "none"} |`,
    );
  }
  lines.push(
    "",
    "Red lines: CRITICAL Field Auto Apply = 0, Unknown Field Mutation = 0,",
    "Unsupported Action Execution = 0, Rule Cycle = 0 (asserted in canonical.spec.ts).",
  );
  return lines.join("\n") + "\n";
}
