import type { RagHit, SopDocument, SopDomain } from '../shared/types.ts';
import { getGeminiClient } from './geminiClient.ts';

// Cache embeddings per docId + policyVersion and deduplicate in-flight requests
const embeddingCache = new Map<string, number[]>();
const embeddingInFlight = new Map<string, Promise<number[]>>();

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_$\-\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export function computeBm25Scores(query: string, docs: SopDocument[]): Map<string, number> {
  const k1 = 1.5;
  const b = 0.75;
  const queryTerms = tokenize(query);
  const tokenizedDocs = docs.map((d) => ({
    docId: d.docId,
    tokens: tokenize(`${d.docId} ${d.sectionTitle} ${d.domain} ${d.content}`),
  }));

  const avgDocLen =
    tokenizedDocs.reduce((acc, d) => acc + d.tokens.length, 0) / Math.max(1, tokenizedDocs.length);

  const docFreq = new Map<string, number>();
  for (const term of new Set(queryTerms)) {
    let count = 0;
    for (const d of tokenizedDocs) {
      if (d.tokens.includes(term)) count += 1;
    }
    docFreq.set(term, count);
  }

  const scores = new Map<string, number>();
  const N = tokenizedDocs.length;

  for (const d of tokenizedDocs) {
    const tfMap = new Map<string, number>();
    for (const tok of d.tokens) {
      tfMap.set(tok, (tfMap.get(tok) ?? 0) + 1);
    }

    let score = 0;
    for (const term of queryTerms) {
      const df = docFreq.get(term) ?? 0;
      if (df === 0) continue;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + (b * d.tokens.length) / Math.max(1, avgDocLen));
      score += idf * (numerator / denominator);
    }
    scores.set(d.docId, Number(score.toFixed(4)));
  }

  return scores;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function reciprocalRankFusion(
  vectorRankedIds: string[],
  bm25RankedIds: string[],
  k = 60,
): Map<string, number> {
  const fused = new Map<string, number>();
  vectorRankedIds.forEach((id, idx) => {
    fused.set(id, (fused.get(id) ?? 0) + 1 / (k + idx + 1));
  });
  bm25RankedIds.forEach((id, idx) => {
    fused.set(id, (fused.get(id) ?? 0) + 1 / (k + idx + 1));
  });
  return fused;
}

async function getEmbedding(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  const res = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: [text],
  });
  const values = res.embeddings?.[0]?.values;
  if (!values || values.length === 0) {
    throw new Error('Embedding service returned empty vector');
  }
  return values;
}

export async function retrieveHybridSops(params: {
  query: string;
  sops: SopDocument[];
  domainFilter?: SopDomain | 'ALL';
  topK?: number;
}): Promise<{ hits: RagHit[]; tokensUsed: number; usedVectorEmbeddings: boolean }> {
  const activeSops = params.sops.filter(
    (s) => s.isActive && (!params.domainFilter || params.domainFilter === 'ALL' || s.domain === params.domainFilter),
  );
  const candidates = activeSops.length > 0 ? activeSops : params.sops.filter((s) => s.isActive);
  if (candidates.length === 0) {
    return { hits: [], tokensUsed: 0, usedVectorEmbeddings: false };
  }

  const bm25Scores = computeBm25Scores(params.query, candidates);
  const bm25Ranked = [...candidates].sort(
    (a, b) => (bm25Scores.get(b.docId) ?? 0) - (bm25Scores.get(a.docId) ?? 0),
  );

  const vectorScores = new Map<string, number>();
  let usedVectorEmbeddings = false;
  let tokensUsed = 0;

  try {
    const [queryVec] = await Promise.all([
      getEmbedding(params.query),
      Promise.all(
        candidates.map(async (doc) => {
          const cacheKey = `${doc.docId}:${doc.policyVersion}`;
          if (!embeddingCache.has(cacheKey)) {
            let pending = embeddingInFlight.get(cacheKey);
            if (!pending) {
              pending = getEmbedding(`${doc.sectionTitle}\n${doc.content}`)
                .then((vec) => {
                  embeddingCache.set(cacheKey, vec);
                  tokensUsed += Math.ceil(doc.content.length / 4);
                  return vec;
                })
                .finally(() => {
                  embeddingInFlight.delete(cacheKey);
                });
              embeddingInFlight.set(cacheKey, pending);
            }
            await pending;
          }
        }),
      ),
    ]);
    tokensUsed += Math.ceil(params.query.length / 4);

    for (const doc of candidates) {
      const cacheKey = `${doc.docId}:${doc.policyVersion}`;
      const docVec = embeddingCache.get(cacheKey)!;
      vectorScores.set(doc.docId, Number(cosineSimilarity(queryVec, docVec).toFixed(4)));
    }
    usedVectorEmbeddings = true;
  } catch (err) {
    // Fallback strictly to BM25 rank when embedding API is unavailable or rate-limited
    console.warn('Vector embedding unavailable, using BM25 fallback:', err);
    for (const doc of candidates) {
      vectorScores.set(doc.docId, 0);
    }
  }

  const vectorRanked = usedVectorEmbeddings
    ? [...candidates].sort((a, b) => (vectorScores.get(b.docId) ?? 0) - (vectorScores.get(a.docId) ?? 0))
    : bm25Ranked;

  const rrfScores = reciprocalRankFusion(
    vectorRanked.map((d) => d.docId),
    bm25Ranked.map((d) => d.docId),
  );

  const topK = params.topK ?? 3;
  const sorted = [...candidates]
    .sort((a, b) => (rrfScores.get(b.docId) ?? 0) - (rrfScores.get(a.docId) ?? 0))
    .slice(0, topK);

  const hits: RagHit[] = sorted.map((doc) => ({
    docId: doc.docId,
    sectionTitle: doc.sectionTitle,
    policyVersion: doc.policyVersion,
    domain: doc.domain,
    content: doc.content,
    vectorScore: vectorScores.get(doc.docId) ?? 0,
    bm25Score: bm25Scores.get(doc.docId) ?? 0,
    rrfScore: Number((rrfScores.get(doc.docId) ?? 0).toFixed(4)),
  }));

  return { hits, tokensUsed, usedVectorEmbeddings };
}
