import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AuditLogRecord,
  CustomerRecord,
  EvalRunSummary,
  SopDocument,
  TicketRecord,
  TransactionRecord,
} from '../shared/types.ts';
import {
  SEED_CUSTOMERS,
  SEED_INITIAL_TICKETS,
  SEED_SOPS,
  SEED_TRANSACTIONS,
} from '../shared/seedData.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const signOutOperator = () => signOut(auth);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function ensureWorkspaceSeeded(user: User): Promise<void> {
  const uid = user.uid;
  const metaPath = `users/${uid}/meta/seedStatus`;
  try {
    const metaSnap = await getDocFromServer(doc(db, 'users', uid, 'meta', 'seedStatus'));
    if (metaSnap.exists() && metaSnap.data()?.seeded === true) {
      return;
    }

    const now = new Date().toISOString();
    const batch1 = writeBatch(db);
    for (const c of SEED_CUSTOMERS) {
      batch1.set(doc(db, 'users', uid, 'customers', c.customerId), {
        ownerId: uid,
        ...c,
      });
    }
    for (const t of SEED_TRANSACTIONS) {
      batch1.set(doc(db, 'users', uid, 'transactions', t.transactionId), {
        ownerId: uid,
        ...t,
      });
    }
    await batch1.commit();

    const batch2 = writeBatch(db);
    for (const s of SEED_SOPS) {
      batch2.set(doc(db, 'users', uid, 'sops', s.docId), {
        ownerId: uid,
        ...s,
      });
    }
    for (const tk of SEED_INITIAL_TICKETS) {
      const { trace, sqlSnapshot, ragHits, criticVerdict, piiDetected, injectionScan, ...rest } = tk;
      batch2.set(doc(db, 'users', uid, 'tickets', tk.ticketId), {
        ownerId: uid,
        ...rest,
        traceJson: JSON.stringify({ trace, sqlSnapshot, ragHits, criticVerdict, piiDetected, injectionScan }),
      });
    }
    batch2.set(doc(db, 'users', uid, 'meta', 'seedStatus'), {
      ownerId: uid,
      seeded: true,
      updatedAt: now,
    });
    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, metaPath);
  }
}

export async function loadWorkspaceFromFirestore(uid: string): Promise<{
  customers: CustomerRecord[];
  transactions: TransactionRecord[];
  sops: SopDocument[];
  tickets: TicketRecord[];
  auditLogs: AuditLogRecord[];
  evalRuns: EvalRunSummary[];
}> {
  const basePath = `users/${uid}`;
  try {
    const [custSnap, txnSnap, sopSnap, tktSnap, auditSnap, evalSnap] = await Promise.all([
      getDocs(query(collection(db, basePath, 'customers'), limit(50))),
      getDocs(query(collection(db, basePath, 'transactions'), limit(50))),
      getDocs(query(collection(db, basePath, 'sops'), limit(50))),
      getDocs(query(collection(db, basePath, 'tickets'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, basePath, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, basePath, 'evalRuns'), orderBy('createdAt', 'desc'), limit(20))),
    ]);

    const customers = custSnap.docs.map((d) => {
      const data = d.data();
      return {
        customerId: data.customerId,
        tier: data.tier,
        kycStatus: data.kycStatus,
        disputeCount90d: data.disputeCount90d,
        accountAgeDays: data.accountAgeDays,
        region: data.region,
        createdAt: data.createdAt,
      } as CustomerRecord;
    });

    const transactions = txnSnap.docs.map((d) => {
      const data = d.data();
      return {
        transactionId: data.transactionId,
        customerId: data.customerId,
        amountUsd: data.amountUsd,
        merchantName: data.merchantName,
        category: data.category,
        status: data.status,
        timestampIso: data.timestampIso,
      } as TransactionRecord;
    });

    const sops = sopSnap.docs.map((d) => {
      const data = d.data();
      return {
        docId: data.docId,
        sectionTitle: data.sectionTitle,
        policyVersion: data.policyVersion,
        domain: data.domain,
        isActive: data.isActive,
        content: data.content,
        createdAt: data.createdAt,
      } as SopDocument;
    });

    const tickets = tktSnap.docs.map((d) => {
      const data = d.data();
      const parsed = data.traceJson ? JSON.parse(data.traceJson) : {};
      return {
        ticketId: data.ticketId,
        threadId: data.threadId,
        customerId: data.customerId ?? '',
        transactionId: data.transactionId ?? '',
        subject: data.subject,
        maskedBody: data.maskedBody,
        status: data.status,
        intent: data.intent,
        severity: data.severity,
        confidence: data.confidence ?? 0,
        requiresHitl: data.requiresHitl,
        hitlReasons: data.hitlReasons ?? [],
        recommendedAction: data.recommendedAction ?? 'REQUEST_DOCS',
        proposedAmountUsd: data.proposedAmountUsd ?? 0,
        citedSopIds: data.citedSopIds ?? [],
        customerReplyDraft: data.customerReplyDraft ?? '',
        internalAuditNote: data.internalAuditNote ?? '',
        reviewerDecision: data.reviewerDecision,
        reviewerId: data.reviewerId,
        reasonCode: data.reasonCode,
        totalTokens: data.totalTokens ?? 0,
        estimatedCostUsd: data.estimatedCostUsd ?? 0,
        latencyMs: data.latencyMs ?? 0,
        trace: parsed.trace ?? [],
        sqlSnapshot: parsed.sqlSnapshot ?? { customer: null, transaction: null },
        ragHits: parsed.ragHits ?? [],
        criticVerdict: parsed.criticVerdict ?? {
          passed: true,
          deterministicChecks: [],
          faithfulnessScore: 1,
          policyViolations: [],
          revisionInstructions: null,
        },
        piiDetected: parsed.piiDetected ?? [],
        injectionScan: parsed.injectionScan ?? { isMalicious: false, riskScore: 0, matchedSignatures: [] },
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      } as TicketRecord;
    });

    const auditLogs = auditSnap.docs.map((d) => d.data() as AuditLogRecord);
    const evalRuns = evalSnap.docs.map((d) => {
      const data = d.data();
      const results = data.reportJson ? JSON.parse(data.reportJson) : [];
      return {
        evalId: data.evalId,
        totalCases: data.totalCases,
        classificationAccuracy: data.classificationAccuracy,
        toolPrecision: data.toolPrecision,
        ragRecallAt3: data.ragRecallAt3,
        policyComplianceRate: data.policyComplianceRate,
        p50LatencyMs: data.p50LatencyMs,
        p95LatencyMs: data.p95LatencyMs,
        avgCostUsd: data.avgCostUsd,
        results,
        createdAt: data.createdAt,
      } as EvalRunSummary;
    });

    return { customers, transactions, sops, tickets, auditLogs, evalRuns };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basePath);
  }
}

export async function saveTicketToFirestore(uid: string, ticket: TicketRecord): Promise<void> {
  const path = `users/${uid}/tickets/${ticket.ticketId}`;
  try {
    const { trace, sqlSnapshot, ragHits, criticVerdict, piiDetected, injectionScan, ...rest } = ticket;
    const payload = {
      ownerId: uid,
      ...rest,
      hitlReasons: (ticket.hitlReasons ?? []).slice(0, 10),
      citedSopIds: (ticket.citedSopIds ?? []).slice(0, 10),
      traceJson: JSON.stringify({
        trace,
        sqlSnapshot,
        ragHits,
        criticVerdict,
        piiDetected,
        injectionScan,
      }).slice(0, 29000),
    };
    await setDoc(doc(db, 'users', uid, 'tickets', ticket.ticketId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTicketDecisionInFirestore(
  uid: string,
  ticketId: string,
  updates: {
    status: 'RESOLVED' | 'REJECTED';
    customerReplyDraft: string;
    reviewerDecision: string;
    reviewerId: string;
    reasonCode: string;
    updatedAt: string;
  },
): Promise<void> {
  const path = `users/${uid}/tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tickets', ticketId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveSopToFirestore(uid: string, sop: SopDocument): Promise<void> {
  const path = `users/${uid}/sops/${sop.docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'sops', sop.docId), {
      ownerId: uid,
      ...sop,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function appendAuditLogToFirestore(uid: string, log: AuditLogRecord): Promise<void> {
  const path = `users/${uid}/auditLogs/${log.auditId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'auditLogs', log.auditId), {
      ownerId: uid,
      ...log,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveEvalRunToFirestore(uid: string, summary: EvalRunSummary): Promise<void> {
  const path = `users/${uid}/evalRuns/${summary.evalId}`;
  try {
    const { results, ...rest } = summary;
    await setDoc(doc(db, 'users', uid, 'evalRuns', summary.evalId), {
      ownerId: uid,
      ...rest,
      reportJson: JSON.stringify(results).slice(0, 39000),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
