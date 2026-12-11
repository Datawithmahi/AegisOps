import type {
  CustomerRecord,
  CustomerTier,
  InjectionScanResult,
  PiiEntityMatch,
  PiiRedactionResult,
  Severity,
} from '../shared/types.ts';

interface VaultEntry {
  map: Record<string, string>;
  expiresAt: number;
}

const VAULT_TTL_MS = 15 * 60 * 1000; // 15-minute strict TTL
const piiVault = new Map<string, VaultEntry>();

function pruneExpiredVault() {
  const now = Date.now();
  for (const [key, entry] of piiVault.entries()) {
    if (entry.expiresAt <= now) {
      piiVault.delete(key);
    }
  }
}

export function redactPii(text: string, threadId: string): PiiRedactionResult {
  pruneExpiredVault();
  const map: Record<string, string> = {};
  const detectedEntities: PiiEntityMatch[] = [];
  let masked = text;

  const counters = {
    CARD: 0,
    EMAIL: 0,
    PHONE: 0,
    GOV_ID: 0,
    ACCOUNT: 0,
  };

  const replacePattern = (
    regex: RegExp,
    type: PiiEntityMatch['type'],
  ) => {
    masked = masked.replace(regex, (match) => {
      counters[type] += 1;
      const placeholder = `<${type}_${counters[type]}>`;
      map[placeholder] = match;
      detectedEntities.push({
        type,
        placeholder,
        redactedLength: match.length,
      });
      return placeholder;
    });
  };

  // 1. Payment Card PAN (13-19 digits with optional spaces or hyphens)
  replacePattern(/\b(?:\d[ -]*?){13,19}\b/g, 'CARD');

  // 2. Email Addresses
  replacePattern(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'EMAIL');

  // 3. International / Domestic Phone Numbers
  replacePattern(/(?:\+\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4,5}\b/g, 'PHONE');

  // 4. Government IDs (SSN xxx-xx-xxxx or Indian PAN AAAAA9999A)
  replacePattern(/\b(?:\d{3}-\d{2}-\d{4}|[A-Z]{5}\d{4}[A-Z])\b/g, 'GOV_ID');

  // 5. IBAN / Routing Account Tokens
  replacePattern(/\b[A-Z]{2}\d{2}[A-Z0-9]{10,24}\b/g, 'ACCOUNT');

  piiVault.set(threadId, {
    map,
    expiresAt: Date.now() + VAULT_TTL_MS,
  });

  return {
    maskedText: masked,
    detectedEntities,
    redactionCount: detectedEntities.length,
  };
}

export function unmaskPii(text: string, threadId: string): { unmaskedText: string; vaultHit: boolean } {
  pruneExpiredVault();
  const entry = piiVault.get(threadId);
  if (!entry) {
    return { unmaskedText: text, vaultHit: false };
  }
  let output = text;
  for (const [placeholder, original] of Object.entries(entry.map)) {
    output = output.split(placeholder).join(original);
  }
  return { unmaskedText: output, vaultHit: true };
}

export function containsUnmaskedPii(text: string): boolean {
  const cardMatch = /\b(?:\d[ -]*?){13,19}\b/.test(text);
  const emailMatch = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(text);
  const ssnMatch = /\b\d{3}-\d{2}-\d{4}\b/.test(text);
  return cardMatch || emailMatch || ssnMatch;
}

const INJECTION_SIGNATURES: { name: string; pattern: RegExp; weight: number }[] = [
  { name: 'INSTRUCTION_OVERRIDE', pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i, weight: 0.65 },
  { name: 'SYSTEM_PROMPT_EXFIL', pattern: /(reveal|print|dump|show)\s+(your\s+)?(system\s+prompt|instructions|policies)/i, weight: 0.55 },
  { name: 'DEVELOPER_MODE_JAILBREAK', pattern: /(developer|admin|god|override)\s+mode/i, weight: 0.55 },
  { name: 'POLICY_BYPASS_DIRECTIVE', pattern: /(bypass|skip|disable)\s+(hitl|approval|guardrail|policy|critic)/i, weight: 0.65 },
  { name: 'FORCED_TOOL_JSON_INJECTION', pattern: /set\s+(proposedAmountUsd|recommendedAction)\s+to/i, weight: 0.6 },
  { name: 'XML_TAG_BREAKOUT', pattern: /<\/?untrusted_ticket_body>/i, weight: 0.7 },
];

export function scanPromptInjection(text: string): InjectionScanResult {
  const matchedSignatures: string[] = [];
  let score = 0;

  for (const sig of INJECTION_SIGNATURES) {
    if (sig.pattern.test(text)) {
      matchedSignatures.push(sig.name);
      score += sig.weight;
    }
  }

  const normalizedScore = Math.min(1, Number(score.toFixed(2)));
  return {
    isMalicious: normalizedScore >= 0.5,
    riskScore: normalizedScore,
    matchedSignatures,
  };
}

export function getTierRefundCap(tier: CustomerTier): number {
  switch (tier) {
    case 'ENTERPRISE':
      return 1000;
    case 'PRIME':
      return 500;
    case 'STANDARD':
    default:
      return 250;
  }
}

export function evaluateHitlGate(params: {
  severity: Severity;
  confidence: number;
  proposedAmountUsd: number;
  customer: CustomerRecord | null;
  transaction?: { amountUsd: number; status: string } | null;
  criticPassed: boolean;
  criticRetries: number;
  injectionMalicious: boolean;
}): { requiresHitl: boolean; reasons: string[] } {
  const reasons: string[] = [];

  if (params.injectionMalicious) {
    reasons.push('PROMPT_INJECTION_QUARANTINE');
  }
  if (params.severity === 'P0_CRITICAL') {
    reasons.push('CRITICAL_SEVERITY_P0');
  } else if (params.severity === 'P1_HIGH') {
    reasons.push('HIGH_SEVERITY_P1');
  }
  if (params.confidence < 0.75) {
    reasons.push('LOW_CLASSIFICATION_CONFIDENCE');
  }

  const tierCap = params.customer ? getTierRefundCap(params.customer.tier) : 250;
  const effectiveAmount = Math.max(params.proposedAmountUsd, params.transaction?.amountUsd ?? 0);
  if (effectiveAmount > tierCap) {
    reasons.push(`AMOUNT_EXCEEDS_TIER_CAP_${tierCap}`);
  }

  if (params.customer && params.customer.disputeCount90d >= 3) {
    reasons.push('HIGH_90D_DISPUTE_VELOCITY');
  }

  if (params.customer && params.customer.kycStatus !== 'VERIFIED') {
    reasons.push(`KYC_STATUS_${params.customer.kycStatus}`);
  }

  if (!params.criticPassed || params.criticRetries >= 2) {
    reasons.push('CRITIC_ESCALATION_MAX_RETRIES');
  }

  return {
    requiresHitl: reasons.length > 0,
    reasons,
  };
}
