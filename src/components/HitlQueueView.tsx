import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, XCircle } from 'lucide-react';
import type { TicketRecord } from '../shared/types.ts';

interface HitlQueueViewProps {
  tickets: TicketRecord[];
  onSubmitDecision: (params: {
    ticketId: string;
    decision: 'APPROVED' | 'EDITED' | 'REJECTED';
    editedReply: string;
    reasonCode: string;
  }) => Promise<void>;
  onUnmaskDraft: (threadId: string, text: string) => Promise<{ unmaskedText: string; vaultHit: boolean }>;
}

const SEVERITY_ORDER: Record<string, number> = {
  P0_CRITICAL: 0,
  P1_HIGH: 1,
  P2_MEDIUM: 2,
  P3_LOW: 3,
};

export function HitlQueueView({
  tickets,
  onSubmitDecision,
  onUnmaskDraft,
}: HitlQueueViewProps) {
  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');
  const filteredTickets = [...tickets]
    .filter((t) =>
      filterMode === 'pending'
        ? t.status === 'AWAITING_APPROVAL' || t.status === 'QUARANTINED' || t.status === 'AUTO_DRAFTED'
        : true,
    )
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));

  const [selectedId, setSelectedId] = useState<string>(filteredTickets[0]?.ticketId ?? '');
  const activeTicket =
    filteredTickets.find((t) => t.ticketId === selectedId) ?? filteredTickets[0] ?? null;

  const [draftText, setDraftText] = useState('');
  const [reasonCode, setReasonCode] = useState('VERIFIED_SOP_COMPLIANCE');
  const [unmaskedNote, setUnmaskedNote] = useState<string | null>(null);
  const [decisionBanner, setDecisionBanner] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (activeTicket) {
      setDraftText(activeTicket.customerReplyDraft);
      setUnmaskedNote(null);
    }
  }, [activeTicket?.ticketId]);

  const handleUnmask = async () => {
    if (!activeTicket) return;
    const res = await onUnmaskDraft(activeTicket.threadId, draftText);
    setDraftText(res.unmaskedText);
    setUnmaskedNote(
      res.vaultHit
        ? 'Restored PII spans from 15-minute TTL server vault for authorized dispatch.'
        : 'Server vault TTL expired or no placeholders present in draft.',
    );
  };

  const handleDecision = async (decision: 'APPROVED' | 'EDITED' | 'REJECTED') => {
    if (!activeTicket) return;
    setSubmitting(true);
    try {
      const effectiveDecision =
        decision === 'APPROVED' && draftText.trim() !== activeTicket.customerReplyDraft.trim()
          ? 'EDITED'
          : decision;
      await onSubmitDecision({
        ticketId: activeTicket.ticketId,
        decision: effectiveDecision,
        editedReply: draftText,
        reasonCode,
      });
      setDecisionBanner(
        `Finalized ${activeTicket.ticketId}: ${effectiveDecision} (${reasonCode}).`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isTerminal =
    activeTicket?.status === 'RESOLVED' || activeTicket?.status === 'REJECTED';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Human-in-the-Loop Escalation Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review high-severity disputes, policy cap breaches, and quarantined prompt-injection tickets before committing actions.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-md shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode('pending')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              filterMode === 'pending'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pending Review
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              filterMode === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Tickets
          </button>
        </div>
      </div>

      {decisionBanner && (
        <div
          role="status"
          className="p-3 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md flex items-center justify-between gap-4"
        >
          <span>{decisionBanner}</span>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="text-xs font-semibold text-emerald-900 underline whitespace-nowrap"
          >
            View in All Tickets
          </button>
        </div>
      )}

      {filteredTickets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <p className="text-sm text-slate-600">
            No tickets currently match this filter. Submit a new ticket in the Triage Workbench to test escalation gates.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Queue List */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
            {filteredTickets.map((t) => {
              const isSelected = activeTicket?.ticketId === t.ticketId;
              return (
                <button
                  key={t.ticketId}
                  type="button"
                  onClick={() => setSelectedId(t.ticketId)}
                  className={`w-full p-4 text-left transition-colors ${
                    isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="font-semibold text-slate-900">{t.ticketId}</span>
                    <span
                      className={
                        t.status === 'QUARANTINED' || t.status === 'REJECTED'
                          ? 'text-red-700 font-semibold'
                          : t.status === 'AWAITING_APPROVAL'
                            ? 'text-amber-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                      }
                    >
                      {t.status}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-1">{t.subject}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                    <span>{t.severity}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.recommendedAction}</span>
                    <span aria-hidden="true">·</span>
                    <span>${t.proposedAmountUsd.toFixed(2)}</span>
                  </div>
                  {t.hitlReasons.length > 0 && (
                    <p className="mt-1.5 text-[11px] font-mono text-amber-800">
                      Triggers: {t.hitlReasons.join(' · ')}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Reviewer Console */}
          {activeTicket && (
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="border-b border-slate-200 pb-4">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-lg font-semibold text-slate-900">{activeTicket.subject}</h2>
                  <span className="text-xs font-mono text-slate-500">{activeTicket.ticketId}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                  {activeTicket.severity} · {activeTicket.intent} · Proposed {activeTicket.recommendedAction} ($
                  {activeTicket.proposedAmountUsd.toFixed(2)}) · Cited {activeTicket.citedSopIds.join(', ')}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 bg-slate-50 rounded-md space-y-1">
                  <div className="font-semibold text-slate-800">Masked Customer Body</div>
                  <p className="text-slate-600 font-mono whitespace-pre-wrap">{activeTicket.maskedBody}</p>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-md space-y-1">
                  <div className="font-semibold text-slate-800">Internal Audit & DB Context</div>
                  <p className="text-slate-600">{activeTicket.internalAuditNote}</p>
                  {activeTicket.sqlSnapshot.customer && (
                    <p className="font-mono text-slate-700 pt-1 tabular-nums">
                      {activeTicket.sqlSnapshot.customer.customerId} ({activeTicket.sqlSnapshot.customer.tier}) ·{' '}
                      {activeTicket.sqlSnapshot.customer.disputeCount90d} disputes/90d
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor="hitl-draft-editor" className="text-xs font-semibold text-slate-800">
                    Customer Resolution Draft
                  </label>
                  <button
                    type="button"
                    onClick={handleUnmask}
                    disabled={isTerminal}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 disabled:opacity-50"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Unmask PII Preview
                  </button>
                </div>
                <textarea
                  id="hitl-draft-editor"
                  rows={5}
                  disabled={isTerminal}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-900 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {unmaskedNote && <p className="text-xs text-slate-500">{unmaskedNote}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end pt-2">
                <div>
                  <label htmlFor="hitl-reason-code" className="block text-xs font-medium text-slate-700 mb-1">
                    Compliance Reason Code
                  </label>
                  <select
                    id="hitl-reason-code"
                    disabled={isTerminal}
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 disabled:bg-slate-50"
                  >
                    <option value="VERIFIED_SOP_COMPLIANCE">VERIFIED_SOP_COMPLIANCE</option>
                    <option value="MANUAL_FRAUD_ESCALATION">MANUAL_FRAUD_ESCALATION</option>
                    <option value="POLICY_EXCEPTION_APPROVED">POLICY_EXCEPTION_APPROVED</option>
                    <option value="INJECTION_OR_ABUSE_REJECTED">INJECTION_OR_ABUSE_REJECTED</option>
                  </select>
                </div>

                {isTerminal ? (
                  <div className="text-xs font-mono text-slate-600 text-right">
                    Finalized: {activeTicket.reviewerDecision} ({activeTicket.reasonCode})
                  </div>
                ) : (
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDecision('REJECTED')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      Reject Escalation
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDecision('APPROVED')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Approve & Dispatch
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
