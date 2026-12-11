import { useState } from 'react';
import { Play, ShieldAlert, ShieldCheck, ArrowRight, RotateCcw } from 'lucide-react';
import type {
  CustomerRecord,
  TicketRecord,
  TransactionRecord,
} from '../shared/types.ts';
import { TICKET_PRESETS } from '../shared/seedData.ts';

interface TriageWorkbenchProps {
  customers: CustomerRecord[];
  transactions: TransactionRecord[];
  tickets: TicketRecord[];
  selectedTicketId: string;
  onSelectTicket: (ticketId: string) => void;
  onRunTriage: (payload: {
    customerId: string;
    transactionId: string;
    subject: string;
    body: string;
  }) => Promise<void>;
  isSubmitting: boolean;
  submitError: string | null;
  onOpenHitlQueue: () => void;
}

function getStatusTextClass(status: string): string {
  switch (status) {
    case 'QUARANTINED':
    case 'BLOCKED':
    case 'REJECTED':
      return 'text-red-700';
    case 'AWAITING_APPROVAL':
    case 'ESCALATED':
    case 'REVISED':
      return 'text-amber-700';
    case 'RESOLVED':
    case 'AUTO_DRAFTED':
    case 'PASSED':
      return 'text-emerald-700';
    default:
      return 'text-slate-700';
  }
}

export function TriageWorkbench({
  customers,
  transactions,
  tickets,
  selectedTicketId,
  onSelectTicket,
  onRunTriage,
  isSubmitting,
  submitError,
  onOpenHitlQueue,
}: TriageWorkbenchProps) {
  const [customerId, setCustomerId] = useState(TICKET_PRESETS[0].customerId);
  const [transactionId, setTransactionId] = useState(TICKET_PRESETS[0].transactionId);
  const [subject, setSubject] = useState(TICKET_PRESETS[0].subject);
  const [body, setBody] = useState(TICKET_PRESETS[0].body);
  const [validationError, setValidationError] = useState<string | null>(null);

  const selectedTicket = tickets.find((t) => t.ticketId === selectedTicketId) ?? tickets[0] ?? null;

  const applyPreset = (idx: number) => {
    const preset = TICKET_PRESETS[idx];
    if (!preset) return;
    setCustomerId(preset.customerId);
    setTransactionId(preset.transactionId);
    setSubject(preset.subject);
    setBody(preset.body);
    setValidationError(null);
  };

  const handleClear = () => {
    setSubject('');
    setBody('');
    setValidationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) {
      setValidationError('Ticket subject and message body are required before running triage.');
      return;
    }
    setValidationError(null);
    await onRunTriage({
      customerId,
      transactionId,
      subject: subject.trim(),
      body: body.trim(),
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Multi-Agent Triage Workbench
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Ingest support tickets through PII masking, prompt-injection screening, parallel context and policy RAG retrieval, and critic verification.
          </p>
        </div>
        <div className="flex items-center gap-6 text-sm text-slate-600 font-mono tabular-nums shrink-0">
          <span>{tickets.length} Triaged</span>
          <span aria-hidden="true">·</span>
          <span>
            {tickets.filter((t) => t.status === 'AWAITING_APPROVAL' || t.status === 'QUARANTINED').length} Escalated
          </span>
        </div>
      </div>

      {/* Main 12-Col Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Intake & Presets */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Ticket Intake</h2>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Clear Form
            </button>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500 mb-2">Scenario Presets</p>
            <div className="flex flex-wrap gap-1.5">
              {TICKET_PRESETS.map((preset, idx) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(idx)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors text-left"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="intake-customer" className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Account
                </label>
                <select
                  id="intake-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">None (Extract from text)</option>
                  {customers.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.customerId} ({c.tier})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="intake-txn" className="block text-xs font-medium text-slate-700 mb-1">
                  Transaction Reference
                </label>
                <select
                  id="intake-txn"
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">None (Extract from text)</option>
                  {transactions.map((t) => (
                    <option key={t.transactionId} value={t.transactionId}>
                      {t.transactionId} · ${t.amountUsd.toFixed(0)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="intake-subject" className="block text-xs font-medium text-slate-700 mb-1">
                Ticket Subject
              </label>
              <input
                id="intake-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Enter customer or IT incident subject..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="intake-body" className="block text-xs font-medium text-slate-700 mb-1">
                Ticket Message Body
              </label>
              <textarea
                id="intake-body"
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Include dispute details, card/email PII to test masking, or adversarial instructions..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {(validationError || submitError) && (
              <div
                role="alert"
                className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md"
              >
                {validationError || submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              {isSubmitting ? 'Running Multi-Agent Pipeline...' : 'Run Triage Pipeline'}
            </button>
          </form>

          {/* Recent Triaged Selector */}
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-500 mb-2">Recent Triaged Tickets</h3>
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {tickets.map((t) => {
                const isSelected = selectedTicket?.ticketId === t.ticketId;
                return (
                  <button
                    key={t.ticketId}
                    type="button"
                    onClick={() => onSelectTicket(t.ticketId)}
                    className={`w-full py-2.5 px-2 text-left transition-colors rounded ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">{t.ticketId}</span>
                      <span className={`font-mono font-semibold ${getStatusTextClass(t.status)}`}>
                        {t.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 truncate mt-0.5">{t.subject}</p>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      <span>{t.severity}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.intent}</span>
                      <span aria-hidden="true">·</span>
                      <span>${t.proposedAmountUsd.toFixed(2)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Execution Trace & Evidence Inspector */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          {!selectedTicket ? (
            <div className="py-12 text-center">
              <p className="text-sm text-slate-600">
                Submit a ticket on the left to inspect agent execution steps, PII redaction, and policy RAG grounding.
              </p>
            </div>
          ) : (
            <>
              {/* Ticket Summary Header */}
              <div className="border-b border-slate-200 pb-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-slate-900">{selectedTicket.subject}</h2>
                  <span
                    className={`text-xs font-mono font-semibold ${getStatusTextClass(selectedTicket.status)}`}
                  >
                    {selectedTicket.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
                  <span>{selectedTicket.ticketId}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedTicket.severity}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedTicket.intent}</span>
                  <span aria-hidden="true">·</span>
                  <span>Confidence {selectedTicket.confidence.toFixed(2)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedTicket.totalTokens.toLocaleString()} tok</span>
                  <span aria-hidden="true">·</span>
                  <span>${selectedTicket.estimatedCostUsd.toFixed(4)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedTicket.latencyMs} ms</span>
                </div>

                {selectedTicket.requiresHitl &&
                  (selectedTicket.status === 'AWAITING_APPROVAL' ||
                    selectedTicket.status === 'QUARANTINED') && (
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-amber-700 font-medium">
                        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          HITL Gate Triggered: {selectedTicket.hitlReasons.join(' · ')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenHitlQueue}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                      >
                        Review in HITL Queue
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
              </div>

              {/* Execution Trace Timeline */}
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Stateful Agent Execution Trace
                </h3>
                <div className="divide-y divide-slate-100 border-t border-b border-slate-200">
                  {selectedTicket.trace.map((step) => (
                    <div key={step.node} className="py-2.5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900">{step.label}</span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className={`font-mono font-medium ${getStatusTextClass(step.status)}`}>
                            {step.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{step.summary}</p>
                      </div>
                      <div className="text-right text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        <div>{step.latencyMs} ms</div>
                        {step.tokensUsed > 0 && <div>{step.tokensUsed} tok</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* PII Guardrail & Context Snapshot */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    PII Redaction & Masked Prompt Body
                  </h3>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    Redacted spans: {selectedTicket.piiDetected.length} · Injection risk:{' '}
                    {selectedTicket.injectionScan.riskScore.toFixed(2)}
                  </p>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 font-mono whitespace-pre-wrap break-words">
                    {selectedTicket.maskedBody}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Parameterized DB Context Snapshot
                  </h3>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-1.5 font-mono tabular-nums text-slate-700">
                    {selectedTicket.sqlSnapshot.customer ? (
                      <div>
                        Customer: {selectedTicket.sqlSnapshot.customer.customerId} ·{' '}
                        {selectedTicket.sqlSnapshot.customer.tier} · KYC{' '}
                        {selectedTicket.sqlSnapshot.customer.kycStatus} ·{' '}
                        {selectedTicket.sqlSnapshot.customer.disputeCount90d} disputes/90d
                      </div>
                    ) : (
                      <div>Customer: Not resolved</div>
                    )}
                    {selectedTicket.sqlSnapshot.transaction ? (
                      <div>
                        Txn: {selectedTicket.sqlSnapshot.transaction.transactionId} · $
                        {selectedTicket.sqlSnapshot.transaction.amountUsd.toFixed(2)} ·{' '}
                        {selectedTicket.sqlSnapshot.transaction.merchantName} ·{' '}
                        {selectedTicket.sqlSnapshot.transaction.status}
                      </div>
                    ) : (
                      <div>Transaction: Not resolved</div>
                    )}
                  </div>

                  <h4 className="text-xs font-semibold text-slate-700 pt-1">
                    Critic Policy Assertions (Faithfulness {selectedTicket.criticVerdict.faithfulnessScore.toFixed(2)})
                  </h4>
                  <ul className="space-y-1 text-xs">
                    {selectedTicket.criticVerdict.deterministicChecks.map((chk) => (
                      <li key={chk.name} className="flex items-start gap-2 text-slate-700">
                        {chk.passed ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          <strong className="font-medium">{chk.name}:</strong> {chk.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Grounded Resolution Draft & Citations */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Proposed Resolution & Customer Draft
                  </h3>
                  <div className="text-xs font-mono tabular-nums text-slate-700">
                    Action: <strong>{selectedTicket.recommendedAction}</strong> · Amount:{' '}
                    <strong>${selectedTicket.proposedAmountUsd.toFixed(2)}</strong> · Cited:{' '}
                    {selectedTicket.citedSopIds.join(', ')}
                  </div>
                </div>
                <p className="text-xs text-slate-600">{selectedTicket.internalAuditNote}</p>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-sm text-slate-800 whitespace-pre-wrap">
                  {selectedTicket.customerReplyDraft}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
