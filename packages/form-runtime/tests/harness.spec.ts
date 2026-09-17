import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../cases";
import { buildRuntimeReport, renderReportMarkdown } from "../src/harness/report";

describe("runtime benchmark harness (T15)", () => {
  it("reports 30/30 and writes the runtime report artifacts", () => {
    const report = buildRuntimeReport(CANONICAL_CASES);
    expect(report.totalCases).toBe(30);
    expect(report.passed).toBe(30);
    expect(report.failed).toBe(0);
    expect(report.cases).toHaveLength(30);
    for (const row of report.cases) {
      expect(row.runtimeSuccess, row.caseId).toBe(true);
      expect(row.finalStateMatch, row.caseId).toBe(true);
      expect(row.ruleCycleDetected, row.caseId).toBe(false);
    }

    const markdown = renderReportMarkdown(report);
    expect(markdown).toContain("30/30");

    const reportDir = new URL("../reports/", import.meta.url).pathname;
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(
      `${reportDir}runtime-report.json`,
      JSON.stringify(report, null, 2),
      "utf-8",
    );
    writeFileSync(`${reportDir}runtime-report.md`, markdown, "utf-8");
  });
});
