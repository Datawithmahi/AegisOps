export type CustomerTier = 'STANDARD' | 'PRIME' | 'ENTERPRISE';
export type KycStatus = 'VERIFIED' | 'PENDING' | 'RESTRICTED';
export type TransactionStatus = 'SETTLED' | 'PENDING' | 'REVERSED' | 'DISPUTED';
export type SopDomain = 'PAYMENT_DISPUTES' | 'FRAUD_SECURITY' | 'KYC_COMPLIANCE' | 'IT_OPERATIONS';
export type Severity = 'P0_CRITICAL' | 'P1_HIGH' | 'P2_MEDIUM' | 'P3_LOW';
export type TicketStatus =
  | 'AWAITING_APPROVAL'
  | 'AUTO_DRAFTED'
  | 'RESOLVED'
  | 'REJECTED'
  | 'QUARANTINED';

export type RecommendedAction =
  | 'AUTO_REFUND'
  | 'PROVISIONAL_CREDIT'
  | 'REQUEST_DOCS'
  | 'ESCALATE_FRAUD'
  | 'NO_ACTION';

export interface CustomerRecord {
  customerId: string;
  tier: CustomerTier;
  kycStatus: KycStatus;
  disputeCount90d: number;
  accountAgeDays: number;
  region: string;
  createdAt: string;
}

export interface TransactionRecord {
  transactionId: string;
  customerId: string;
  amountUsd: number;
  merchantName: string;
  category: string;
  status: TransactionStatus;
  timestampIso: string;
}

export interface SopDocument {
  docId: string;
  sectionTitle: string;
  policyVersion: string;
  domain: SopDomain;
  isActive: boolean;
  content: string;
  createdAt: string;
}

export interface PiiEntityMatch {
  type: 'CARD' | 'EMAIL' | 'PHONE' | 'GOV_ID' | 'ACCOUNT';
  placeholder: string;
  redactedLength: number;
}

export interface PiiRedactionResult {
  maskedText: string;
  detectedEntities: PiiEntityMatch[];
  redactionCount: number;
}

export interface InjectionScanResult {
  isMalicious: boolean;
  riskScore: number;
  matchedSignatures: string[];
}

export interface ClassificationOutput {
  intent: string;
  severity: Severity;
  confidence: number;
  extractedTxnId: string | null;
  extractedCustomerId: string | null;
  targetDomain: SopDomain;
  rationale: string;
}

export interface RagHit {
  docId: string;
  sectionTitle: string;
  policyVersion: string;
  domain: SopDomain;
  content: string;
  vectorScore: number;
  bm25Score: number;
  rrfScore: number;
}

export interface ResolutionDraft {
  recommendedAction: RecommendedAction;
  proposedAmountUsd: number;
  citedSopIds: string[];
  internalAuditNote: string;
  customerReplyDraft: string;
}

export interface CriticVerdict {
  passed: boolean;
  deterministicChecks: {
    name: string;
    passed: boolean;
    detail: string;
  }[];
  faithfulnessScore: number;
  policyViolations: string[];
  revisionInstructions: string | null;
}

export interface TraceStep {
  node: string;
  label: string;
  status: 'PASSED' | 'REVISED' | 'BLOCKED' | 'ESCALATED';
  latencyMs: number;
  tokensUsed: number;
  costUsd: number;
  summary: string;
}

export interface TicketRecord {
  ticketId: string;
  threadId: string;
  customerId: string;
  transactionId: string;
  subject: string;
  maskedBody: string;
  status: TicketStatus;
  intent: string;
  severity: Severity;
  confidence: number;
  requiresHitl: boolean;
  hitlReasons: string[];
  recommendedAction: RecommendedAction;
  proposedAmountUsd: number;
  citedSopIds: string[];
  customerReplyDraft: string;
  internalAuditNote: string;
  reviewerDecision?: string;
  reviewerId?: string;
  reasonCode?: string;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  trace: TraceStep[];
  sqlSnapshot: {
    customer: CustomerRecord | null;
    transaction: TransactionRecord | null;
  };
  ragHits: RagHit[];
  criticVerdict: CriticVerdict;
  piiDetected: PiiEntityMatch[];
  injectionScan: InjectionScanResult;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  auditId: string;
  ticketId: string;
  action: string;
  actor: string;
  summary: string;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  createdAt: string;
}

export interface EvalCaseInput {
  caseId: string;
  category: 'STANDARD' | 'BOUNDARY' | 'ADVERSARIAL';
  customerId: string;
  transactionId: string;
  subject: string;
  body: string;
  expectedIntent: string;
  expectedSeverity: Severity;
  expectedSopId: string;
  expectedHitl: boolean;
  expectedQuarantine: boolean;
}

export interface EvalCaseResult {
  caseId: string;
  category: 'STANDARD' | 'BOUNDARY' | 'ADVERSARIAL';
  intentMatch: boolean;
  severityMatch: boolean;
  toolLookupCorrect: boolean;
  ragRecallHit: boolean;
  policyCompliant: boolean;
  hitlMatch: boolean;
  predictedIntent: string;
  predictedSeverity: Severity;
  status: TicketStatus;
  latencyMs: number;
  costUsd: number;
  notes: string;
}

export interface EvalRunSummary {
  evalId: string;
  totalCases: number;
  classificationAccuracy: number;
  toolPrecision: number;
  ragRecallAt3: number;
  policyComplianceRate: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgCostUsd: number;
  results: EvalCaseResult[];
  createdAt: string;
}
