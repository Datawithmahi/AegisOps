import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  GOLDEN_EVAL_CASES,
  SEED_CUSTOMERS,
  SEED_INITIAL_TICKETS,
  SEED_SOPS,
  SEED_TRANSACTIONS,
  TICKET_PRESETS,
} from './src/shared/seedData.ts';
import type {
  CustomerRecord,
  SopDocument,
  SopDomain,
  TransactionRecord,
} from './src/shared/types.ts';
import { unmaskPii } from './src/server/guardrails.ts';
import { extractApiErrorInfo } from './src/server/geminiClient.ts';
import { runTriagePipeline } from './src/server/pipeline.ts';
import { retrieveHybridSops } from './src/server/rag.ts';
import { runEvaluationSuite } from './src/server/evalRunner.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

// Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    timestamp: new Date().toISOString(),
  });
});

// Deterministic Enterprise Seed Bundle
app.get('/api/workspace/seed', (_req, res) => {
  res.json({
    customers: SEED_CUSTOMERS,
    transactions: SEED_TRANSACTIONS,
    sops: SEED_SOPS,
    tickets: SEED_INITIAL_TICKETS,
    presets: TICKET_PRESETS,
    goldenCasesCount: GOLDEN_EVAL_CASES.length,
  });
});

// Live Multi-Agent Triage Pipeline
app.post('/api/triage', async (req, res) => {
  try {
    const {
      subject,
      body,
      customerId,
      transactionId,
      customers,
      transactions,
      sops,
    } = req.body as {
      subject?: string;
      body?: string;
      customerId?: string;
      transactionId?: string;
      customers?: CustomerRecord[];
      transactions?: TransactionRecord[];
      sops?: SopDocument[];
    };

    if (!subject || !subject.trim() || !body || !body.trim()) {
      res.status(400).json({ error: 'Both ticket subject and body are required.' });
      return;
    }

    const ticket = await runTriagePipeline({
      subject: subject.trim(),
      body: body.trim(),
      customerId: customerId?.trim() || '',
      transactionId: transactionId?.trim() || '',
      customers: Array.isArray(customers) && customers.length > 0 ? customers : SEED_CUSTOMERS,
      transactions: Array.isArray(transactions) && transactions.length > 0 ? transactions : SEED_TRANSACTIONS,
      sops: Array.isArray(sops) && sops.length > 0 ? sops : SEED_SOPS,
    });

    res.json({ ticket });
  } catch (err) {
    console.error('Triage pipeline failure:', err);
    const { status, message } = extractApiErrorInfo(err, 'Multi-agent triage pipeline failed.');
    res.status(status).json({ error: message });
  }
});

// Unmask PII placeholders post-HITL / reviewer authorization via TTL Vault
app.post('/api/triage/unmask', (req, res) => {
  const { threadId, text } = req.body as { threadId?: string; text?: string };
  if (!threadId || !text) {
    res.status(400).json({ error: 'threadId and text are required.' });
    return;
  }
  const result = unmaskPii(text, threadId);
  res.json(result);
});

// Live Hybrid Vector + BM25 RRF Policy Search
app.post('/api/sops/search', async (req, res) => {
  try {
    const { query, domainFilter, sops, topK } = req.body as {
      query?: string;
      domainFilter?: SopDomain | 'ALL';
      sops?: SopDocument[];
      topK?: number;
    };
    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    const result = await retrieveHybridSops({
      query: query.trim(),
      sops: Array.isArray(sops) && sops.length > 0 ? sops : SEED_SOPS,
      domainFilter: domainFilter ?? 'ALL',
      topK: topK ?? 4,
    });
    res.json(result);
  } catch (err) {
    console.error('SOP search error:', err);
    const { status, message } = extractApiErrorInfo(err, 'Policy retrieval failed.');
    res.status(status).json({ error: message });
  }
});

// Automated Benchmark Evaluation Suite
app.post('/api/eval/run', async (req, res) => {
  try {
    const { limit, customers, transactions, sops } = req.body as {
      limit?: number;
      customers?: CustomerRecord[];
      transactions?: TransactionRecord[];
      sops?: SopDocument[];
    };
    const count = Math.min(GOLDEN_EVAL_CASES.length, Math.max(1, limit ?? GOLDEN_EVAL_CASES.length));
    const summary = await runEvaluationSuite({
      cases: GOLDEN_EVAL_CASES.slice(0, count),
      customers: Array.isArray(customers) && customers.length > 0 ? customers : SEED_CUSTOMERS,
      transactions: Array.isArray(transactions) && transactions.length > 0 ? transactions : SEED_TRANSACTIONS,
      sops: Array.isArray(sops) && sops.length > 0 ? sops : SEED_SOPS,
    });
    res.json({ summary });
  } catch (err) {
    console.error('Evaluation suite error:', err);
    const { status, message } = extractApiErrorInfo(err, 'Automated evaluation run failed.');
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisOps server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
