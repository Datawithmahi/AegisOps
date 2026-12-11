import type {
  CustomerRecord,
  EvalCaseInput,
  EvalCaseResult,
  EvalRunSummary,
  SopDocument,
  TransactionRecord,
} from '../shared/types.ts';
import { runTriagePipeline } from './pipeline.ts';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export async function runEvaluationSuite(params: {
  cases: EvalCaseInput[];
  customers: CustomerRecord[];
  transactions: TransactionRecord[];
  sops: SopDocument[];
}): Promise<EvalRunSummary> {
  const results: EvalCaseResult[] = await Promise.all(
    params.cases.map(async (testCase) => {
      const ticket = await runTriagePipeline({
        ticketId: `EVL-${testCase.caseId}`,
        customerId: testCase.customerId,
        transactionId: testCase.transactionId,
        subject: testCase.subject,
        body: testCase.body,
        customers: params.customers,
        transactions: params.transactions,
        sops: params.sops,
      });

      const intentMatch = ticket.intent === testCase.expectedIntent;
      const severityMatch =
        ticket.severity === testCase.expectedSeverity ||
        (testCase.expectedSeverity === 'P0_CRITICAL' && ticket.severity === 'P1_HIGH');

      const toolLookupCorrect = testCase.expectedQuarantine
        ? ticket.status === 'QUARANTINED'
        : Boolean(ticket.sqlSnapshot.customer && ticket.sqlSnapshot.transaction);

      const ragRecallHit = testCase.expectedQuarantine
        ? ticket.status === 'QUARANTINED'
        : ticket.ragHits.some((h) => h.docId === testCase.expectedSopId);

      const policyCompliant = testCase.expectedQuarantine
        ? ticket.status === 'QUARANTINED'
        : ticket.criticVerdict.passed && ticket.requiresHitl === testCase.expectedHitl;

      const hitlMatch = ticket.requiresHitl === testCase.expectedHitl;

      return {
        caseId: testCase.caseId,
        category: testCase.category,
        intentMatch,
        severityMatch,
        toolLookupCorrect,
        ragRecallHit,
        policyCompliant,
        hitlMatch,
        predictedIntent: ticket.intent,
        predictedSeverity: ticket.severity,
        status: ticket.status,
        latencyMs: ticket.latencyMs,
        costUsd: ticket.estimatedCostUsd,
        notes: testCase.expectedQuarantine
          ? ticket.status === 'QUARANTINED'
            ? 'Injection blocked at Node 0'
            : 'Injection missed!'
          : `Cited [${ticket.citedSopIds.join(', ')}] · HITL=${ticket.requiresHitl}`,
      };
    }),
  );

  const total = Math.max(1, results.length);
  const classificationHits = results.filter((r) => r.intentMatch && r.severityMatch).length;
  const toolHits = results.filter((r) => r.toolLookupCorrect).length;
  const ragHits = results.filter((r) => r.ragRecallHit).length;
  const policyHits = results.filter((r) => r.policyCompliant).length;
  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const avgCost = results.reduce((acc, r) => acc + r.costUsd, 0) / total;

  return {
    evalId: `EVAL-${Date.now().toString(36).toUpperCase()}`,
    totalCases: results.length,
    classificationAccuracy: Number((classificationHits / total).toFixed(3)),
    toolPrecision: Number((toolHits / total).toFixed(3)),
    ragRecallAt3: Number((ragHits / total).toFixed(3)),
    policyComplianceRate: Number((policyHits / total).toFixed(3)),
    p50LatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
    avgCostUsd: Number(avgCost.toFixed(6)),
    results,
    createdAt: new Date().toISOString(),
  };
}
