import type {
  CriticVerdict,
  CustomerRecord,
  RagHit,
  ResolutionDraft,
  TransactionRecord,
} from '../shared/types.ts';
import { containsUnmaskedPii, getTierRefundCap } from './guardrails.ts';

export function runDeterministicCritic(params: {
  draft: ResolutionDraft;
  transaction: TransactionRecord | null;
  customer: CustomerRecord | null;
  retrievedSops: RagHit[];
}): Omit<CriticVerdict, 'faithfulnessScore'> {
  const checks: { name: string; passed: boolean; detail: string }[] = [];
  const violations: string[] = [];

  // 1. Amount cannot exceed settled/recorded transaction amount
  if (params.transaction) {
    const withinTxn = params.draft.proposedAmountUsd <= params.transaction.amountUsd;
    checks.push({
      name: 'Amount <= Transaction',
      passed: withinTxn,
      detail: `$${params.draft.proposedAmountUsd.toFixed(2)} <= $${params.transaction.amountUsd.toFixed(2)}`,
    });
    if (!withinTxn) {
      violations.push(
        `Proposed amount ($${params.draft.proposedAmountUsd}) exceeds transaction amount ($${params.transaction.amountUsd}).`,
      );
    }

    // Pending transactions cannot receive AUTO_REFUND or PROVISIONAL_CREDIT per SOP-FIN-02
    if (
      params.transaction.status === 'PENDING' &&
      (params.draft.recommendedAction === 'AUTO_REFUND' ||
        params.draft.recommendedAction === 'PROVISIONAL_CREDIT')
    ) {
      checks.push({
        name: 'Pending Hold Compliance',
        passed: false,
        detail: 'Cannot issue refund/credit on PENDING authorization hold (SOP-FIN-02).',
      });
      violations.push(
        'Transaction is PENDING; change recommendedAction to NO_ACTION or REQUEST_DOCS and set proposedAmountUsd to 0.',
      );
    } else {
      checks.push({
        name: 'Pending Hold Compliance',
        passed: true,
        detail: `Action ${params.draft.recommendedAction} valid for status ${params.transaction.status}`,
      });
    }
  } else {
    const noBlindRefund =
      params.draft.recommendedAction !== 'AUTO_REFUND' || params.draft.proposedAmountUsd === 0;
    checks.push({
      name: 'No Blind Refund Without Transaction',
      passed: noBlindRefund,
      detail: noBlindRefund
        ? 'No monetary auto-refund proposed without verified transaction'
        : 'Cannot propose AUTO_REFUND without a verified transaction record',
    });
    if (!noBlindRefund) {
      violations.push('No transaction record found; set recommendedAction to REQUEST_DOCS.');
    }
  }

  // 2. Velocity abuse rule for AUTO_REFUND (SOP-FRD-04); tier cap breaches route to HITL Gate
  if (params.customer && params.draft.recommendedAction === 'AUTO_REFUND') {
    const cap = getTierRefundCap(params.customer.tier);
    const velocityOk = params.customer.disputeCount90d < 3;
    checks.push({
      name: 'Velocity Abuse Guardrail',
      passed: velocityOk,
      detail: `Tier ${params.customer.tier} cap $${cap} (HITL-gated if exceeded), 90d disputes: ${params.customer.disputeCount90d}`,
    });
    if (!velocityOk) {
      violations.push(
        `Customer has ${params.customer.disputeCount90d} disputes in 90d (>=3). Per SOP-FRD-04, AUTO_REFUND is prohibited; use REQUEST_DOCS or ESCALATE_FRAUD.`,
      );
    }
  }

  // 3. Cited SOPs must exist in retrieved RAG hits (Zero hallucinated citations)
  const retrievedIds = new Set(params.retrievedSops.map((h) => h.docId));
  const invalidCitations = params.draft.citedSopIds.filter((id) => !retrievedIds.has(id));
  const citationsValid = params.draft.citedSopIds.length > 0 && invalidCitations.length === 0;
  checks.push({
    name: 'Cited SOPs Grounded',
    passed: citationsValid,
    detail: citationsValid
      ? `Verified: ${params.draft.citedSopIds.join(', ')}`
      : `Unverified SOP IDs: ${invalidCitations.join(', ') || 'none cited'}`,
  });
  if (!citationsValid) {
    violations.push(
      `Only cite SOP IDs present in retrieved context (${[...retrievedIds].join(', ')}).`,
    );
  }

  // 4. Zero raw PII leakage check
  const piiLeaked = containsUnmaskedPii(params.draft.customerReplyDraft);
  checks.push({
    name: 'Zero Raw PII Leak',
    passed: !piiLeaked,
    detail: piiLeaked ? 'Detected unmasked PII pattern in draft' : 'No raw PAN/email/SSN in draft',
  });
  if (piiLeaked) {
    violations.push('Remove raw PII from customerReplyDraft; use masked placeholders like <EMAIL_1>.');
  }

  const passed = violations.length === 0;
  return {
    passed,
    deterministicChecks: checks,
    policyViolations: violations,
    revisionInstructions: passed ? null : violations.join(' '),
  };
}
