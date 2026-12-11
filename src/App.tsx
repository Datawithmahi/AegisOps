import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { TopNav, type WorkspaceTab } from './components/TopNav.tsx';
import { TriageWorkbench } from './components/TriageWorkbench.tsx';
import { HitlQueueView } from './components/HitlQueueView.tsx';
import { KnowledgeAndDbView } from './components/KnowledgeAndDbView.tsx';
import { EvalAndAuditView } from './components/EvalAndAuditView.tsx';
import {
  appendAuditLogToFirestore,
  auth,
  ensureWorkspaceSeeded,
  loadWorkspaceFromFirestore,
  saveEvalRunToFirestore,
  saveSopToFirestore,
  saveTicketToFirestore,
  signInWithGoogle,
  signOutOperator,
  testFirestoreConnection,
  updateTicketDecisionInFirestore,
} from './lib/firebase.ts';
import {
  SEED_CUSTOMERS,
  SEED_INITIAL_TICKETS,
  SEED_SOPS,
  SEED_TRANSACTIONS,
} from './shared/seedData.ts';
import type {
  AuditLogRecord,
  CustomerRecord,
  EvalRunSummary,
  RagHit,
  SopDocument,
  SopDomain,
  TicketRecord,
  TransactionRecord,
} from './shared/types.ts';

function WorkspaceApp() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workbench');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [customers, setCustomers] = useState<CustomerRecord[]>(SEED_CUSTOMERS);
  const [transactions, setTransactions] = useState<TransactionRecord[]>(SEED_TRANSACTIONS);
  const [sops, setSops] = useState<SopDocument[]>(SEED_SOPS);
  const [tickets, setTickets] = useState<TicketRecord[]>(SEED_INITIAL_TICKETS);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([
    {
      auditId: 'AUD-SEED01',
      ticketId: 'TKT-9014',
      action: 'TRIAGE_ESCALATED',
      actor: 'AegisOps Pipeline',
      summary: 'P1_HIGH unauthorized charge ($420.00) escalated to HITL queue per SOP-FRD-03.',
      totalTokens: 1184,
      estimatedCostUsd: 0.0042,
      latencyMs: 1840,
      createdAt: '2026-12-10T18:10:02.000Z',
    },
  ]);
  const [evalRuns, setEvalRuns] = useState<EvalRunSummary[]>([]);

  const [selectedTicketId, setSelectedTicketId] = useState<string>(SEED_INITIAL_TICKETS[0].ticketId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser) {
        try {
          await ensureWorkspaceSeeded(currentUser);
          const loaded = await loadWorkspaceFromFirestore(currentUser.uid);
          if (loaded.customers.length > 0) setCustomers(loaded.customers);
          if (loaded.transactions.length > 0) setTransactions(loaded.transactions);
          if (loaded.sops.length > 0) setSops(loaded.sops);
          if (loaded.tickets.length > 0) {
            setTickets(loaded.tickets);
            setSelectedTicketId(loaded.tickets[0].ticketId);
          }
          if (loaded.auditLogs.length > 0) setAuditLogs(loaded.auditLogs);
          if (loaded.evalRuns.length > 0) setEvalRuns(loaded.evalRuns);
          setSyncNotice(null);
        } catch (err) {
          console.error('Firestore sync error:', err);
          setSyncNotice('Could not sync cloud workspace; continuing with local session state.');
        }
      }
    });
    return unsub;
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    await signOutOperator();
    setCustomers(SEED_CUSTOMERS);
    setTransactions(SEED_TRANSACTIONS);
    setSops(SEED_SOPS);
    setTickets(SEED_INITIAL_TICKETS);
    setEvalRuns([]);
  };

  const handleRunTriage = async (payload: {
    customerId: string;
    transactionId: string;
    subject: string;
    body: string;
  }) => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          customers,
          transactions,
          sops,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to execute triage pipeline.');
      }

      const ticket = data.ticket as TicketRecord;
      setTickets((prev) => [ticket, ...prev]);
      setSelectedTicketId(ticket.ticketId);

      const newLog: AuditLogRecord = {
        auditId: `AUD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        ticketId: ticket.ticketId,
        action:
          ticket.status === 'QUARANTINED'
            ? 'INJECTION_QUARANTINED'
            : ticket.requiresHitl
              ? 'TRIAGE_ESCALATED'
              : 'AUTO_DRAFT_GENERATED',
        actor: 'AegisOps Pipeline',
        summary: `${ticket.severity} ${ticket.intent} · ${ticket.recommendedAction} ($${ticket.proposedAmountUsd.toFixed(2)})`,
        totalTokens: ticket.totalTokens,
        estimatedCostUsd: ticket.estimatedCostUsd,
        latencyMs: ticket.latencyMs,
        createdAt: new Date().toISOString(),
      };
      setAuditLogs((prev) => [newLog, ...prev]);

      if (user) {
        await Promise.all([
          saveTicketToFirestore(user.uid, ticket),
          appendAuditLogToFirestore(user.uid, newLog),
        ]);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Triage execution failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleHitlDecision = async (params: {
    ticketId: string;
    decision: 'APPROVED' | 'EDITED' | 'REJECTED';
    editedReply: string;
    reasonCode: string;
  }) => {
    const newStatus = params.decision === 'REJECTED' ? 'REJECTED' : 'RESOLVED';
    const reviewerId = user?.email ?? 'ops_reviewer_local';
    const updatedAt = new Date().toISOString();

    setTickets((prev) =>
      prev.map((t) =>
        t.ticketId === params.ticketId
          ? {
              ...t,
              status: newStatus,
              customerReplyDraft: params.editedReply,
              reviewerDecision: params.decision,
              reviewerId,
              reasonCode: params.reasonCode,
              updatedAt,
            }
          : t,
      ),
    );

    const auditEntry: AuditLogRecord = {
      auditId: `AUD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      ticketId: params.ticketId,
      action: `HITL_${params.decision}`,
      actor: reviewerId,
      summary: `Reviewer finalized ${params.ticketId} as ${newStatus} (${params.reasonCode}).`,
      totalTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: 0,
      createdAt: updatedAt,
    };
    setAuditLogs((prev) => [auditEntry, ...prev]);

    if (user) {
      await Promise.all([
        updateTicketDecisionInFirestore(user.uid, params.ticketId, {
          status: newStatus,
          customerReplyDraft: params.editedReply,
          reviewerDecision: params.decision,
          reviewerId,
          reasonCode: params.reasonCode,
          updatedAt,
        }),
        appendAuditLogToFirestore(user.uid, auditEntry),
      ]);
    }
  };

  const handleUnmaskDraft = async (threadId: string, text: string) => {
    const res = await fetch('/api/triage/unmask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId, text }),
    });
    if (!res.ok) {
      return { unmaskedText: text, vaultHit: false };
    }
    return (await res.json()) as { unmaskedText: string; vaultHit: boolean };
  };

  const handleAddSop = async (sop: SopDocument) => {
    setSops((prev) => [sop, ...prev.filter((s) => s.docId !== sop.docId)]);
    if (user) {
      await saveSopToFirestore(user.uid, sop);
    }
  };

  const handleSearchSops = async (query: string, domainFilter: SopDomain | 'ALL') => {
    const res = await fetch('/api/sops/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, domainFilter, sops, topK: 4 }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Policy retrieval failed.');
    }
    return data as { hits: RagHit[]; usedVectorEmbeddings: boolean };
  };

  const handleRunEval = async () => {
    const res = await fetch('/api/eval/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 6, customers, transactions, sops }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Evaluation run failed.');
    }
    const summary = data.summary as EvalRunSummary;
    setEvalRuns((prev) => [summary, ...prev]);

    if (user) {
      await saveEvalRunToFirestore(user.uid, summary);
    }
  };

  const pendingHitlCount = tickets.filter(
    (t) => t.status === 'AWAITING_APPROVAL' || t.status === 'QUARANTINED',
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pendingHitlCount={pendingHitlCount}
        user={user}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className="max-w-[1440px] mx-auto px-6 py-8">
        {syncNotice && (
          <div className="mb-6 p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md">
            {syncNotice}
          </div>
        )}

        {activeTab === 'workbench' && (
          <TriageWorkbench
            customers={customers}
            transactions={transactions}
            tickets={tickets}
            selectedTicketId={selectedTicketId}
            onSelectTicket={setSelectedTicketId}
            onRunTriage={handleRunTriage}
            isSubmitting={isSubmitting}
            submitError={submitError}
            onOpenHitlQueue={() => setActiveTab('hitl')}
          />
        )}

        {activeTab === 'hitl' && (
          <HitlQueueView
            tickets={tickets}
            onSubmitDecision={handleHitlDecision}
            onUnmaskDraft={handleUnmaskDraft}
          />
        )}

        {activeTab === 'knowledge' && (
          <KnowledgeAndDbView
            customers={customers}
            transactions={transactions}
            sops={sops}
            onAddSop={handleAddSop}
            onSearchSops={handleSearchSops}
          />
        )}

        {activeTab === 'eval' && (
          <EvalAndAuditView
            evalRuns={evalRuns}
            auditLogs={auditLogs}
            onRunEval={handleRunEval}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
