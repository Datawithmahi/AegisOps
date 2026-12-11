import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import type { AuditLogRecord, EvalRunSummary } from '../shared/types.ts';

interface EvalAndAuditViewProps {
  evalRuns: EvalRunSummary[];
  auditLogs: AuditLogRecord[];
  onRunEval: () => Promise<void>;
}

export function EvalAndAuditView({
  evalRuns,
  auditLogs,
  onRunEval,
}: EvalAndAuditViewProps) {
  const [runningEval, setRunningEval] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const latestEval = evalRuns[0] ?? null;

  const handleRun = async () => {
    setRunningEval(true);
    setEvalError(null);
    try {
      await onRunEval();
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Automated evaluation run failed.');
    } finally {
      setRunningEval(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Automated Evaluation & Audit Ledger
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Benchmark routing accuracy, tool precision, RAG recall, and adversarial policy compliance across the synthetic golden suite.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRun}
          disabled={runningEval}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
          {runningEval ? 'Running 6-Case Golden Suite...' : 'Run 6-Case Golden Suite'}
        </button>
      </div>

      {evalError && (
        <div role="alert" className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
          {evalError}
        </div>
      )}

      {/* Eval Benchmark Results */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">
            Benchmark Evaluation Summary
          </h2>
          {latestEval && (
            <span className="text-xs font-mono text-slate-500">
              {latestEval.evalId} · {latestEval.totalCases} Cases
            </span>
          )}
        </div>

        {!latestEval ? (
          <div className="py-8 text-center">
            <p className="text-sm text-slate-600">
              No evaluation benchmark has been executed yet. Click &ldquo;Run 6-Case Golden Suite&rdquo; to evaluate standard, boundary, and adversarial injection cases live.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6 border-t border-b border-slate-200 py-4 font-mono tabular-nums">
              <div>
                <div className="text-xs text-slate-500 font-sans">Routing Accuracy</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {(latestEval.classificationAccuracy * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 font-sans">Tool Precision</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {(latestEval.toolPrecision * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 font-sans">RAG Recall@3</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {(latestEval.ragRecallAt3 * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 font-sans">Policy Compliance</div>
                <div className="text-xl font-bold text-emerald-700 mt-1">
                  {(latestEval.policyComplianceRate * 100).toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 font-sans">P50 / P95 Latency</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {latestEval.p50LatencyMs} / {latestEval.p95LatencyMs} ms
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 font-sans">Avg Cost / Ticket</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  ${latestEval.avgCostUsd.toFixed(4)}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Case</th>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-3 font-medium">Predicted</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Policy Gate</th>
                    <th className="py-2 pr-3 font-medium">Notes</th>
                    <th className="py-2 text-right font-medium">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {latestEval.results.map((r) => (
                    <tr key={r.caseId} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.caseId}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{r.category}</td>
                      <td className="py-2.5 pr-3 text-slate-800">
                        {r.predictedIntent} · {r.predictedSeverity}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{r.status}</td>
                      <td
                        className={`py-2.5 pr-3 font-semibold ${
                          r.policyCompliant ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {r.policyCompliant ? 'PASS' : 'FAIL'}
                      </td>
                      <td className="py-2.5 pr-3 font-sans text-slate-600">{r.notes}</td>
                      <td className="py-2.5 text-right text-slate-700">{r.latencyMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Immutable Audit Ledger */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4 overflow-x-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Immutable Compliance Audit Log</h2>
          <span className="text-xs font-mono text-slate-500">{auditLogs.length} Events</span>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            Triage executions and HITL approval decisions will be recorded here with token and cost telemetry.
          </p>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Audit ID</th>
                <th className="py-2 pr-3 font-medium">Ticket</th>
                <th className="py-2 pr-3 font-medium">Action</th>
                <th className="py-2 pr-3 font-medium">Actor</th>
                <th className="py-2 pr-3 font-medium">Summary</th>
                <th className="py-2 pr-3 font-medium text-right">Tokens</th>
                <th className="py-2 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {auditLogs.map((log) => (
                <tr key={log.auditId} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3 text-slate-900">{log.auditId}</td>
                  <td className="py-2.5 pr-3 font-semibold text-slate-800">{log.ticketId}</td>
                  <td className="py-2.5 pr-3 text-slate-700">{log.action}</td>
                  <td className="py-2.5 pr-3 font-sans text-slate-700">{log.actor}</td>
                  <td className="py-2.5 pr-3 font-sans text-slate-600">{log.summary}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-700">{log.totalTokens}</td>
                  <td className="py-2.5 text-right text-slate-900">${log.estimatedCostUsd.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
