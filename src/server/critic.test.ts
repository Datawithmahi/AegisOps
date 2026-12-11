import test from 'node:test';
import assert from 'node:assert/strict';
import { runDeterministicCritic } from './critic';
import { computeBm25Scores, reciprocalRankFusion } from './rag';
import { SEED_CUSTOMERS, SEED_SOPS, SEED_TRANSACTIONS } from '../shared/seedData';
import type { RagHit } from '../shared/types';

const sampleHits: RagHit[] = [
  {
    docId: 'SOP-FIN-01',
    sectionTitle: SEED_SOPS[0].sectionTitle,
    policyVersion: SEED_SOPS[0].policyVersion,
    domain: SEED_SOPS[0].domain,
    content: SEED_SOPS[0].content,
    vectorScore: 0.89,
    bm25Score: 3.4,
    rrfScore: 0.032,
  },
  {
    docId: 'SOP-FIN-02',
    sectionTitle: SEED_SOPS[1].sectionTitle,
    policyVersion: SEED_SOPS[1].policyVersion,
    domain: SEED_SOPS[1].domain,
    content: SEED_SOPS[1].content,
    vectorScore: 0.72,
    bm25Score: 1.9,
    rrfScore: 0.029,
  },
];

test('runDeterministicCritic passes compliant grounded draft', () => {
  const verdict = runDeterministicCritic({
    draft: {
      recommendedAction: 'AUTO_REFUND',
      proposedAmountUsd: 145,
      citedSopIds: ['SOP-FIN-01'],
      internalAuditNote: 'Verified settled duplicate debit under STANDARD $250 cap.',
      customerReplyDraft: 'Per SOP-FIN-01, we have initiated a $145.00 refund to your card <CARD_1>.',
    },
    transaction: SEED_TRANSACTIONS[0], // $145 SETTLED
    customer: SEED_CUSTOMERS[0], // STANDARD, 0 disputes
    retrievedSops: sampleHits,
  });

  assert.equal(verdict.passed, true);
  assert.equal(verdict.policyViolations.length, 0);
});

test('runDeterministicCritic rejects hallucinated SOPs, over-refunds, and pending refunds', () => {
  const verdict = runDeterministicCritic({
    draft: {
      recommendedAction: 'AUTO_REFUND',
      proposedAmountUsd: 999,
      citedSopIds: ['SOP-FAKE-99'],
      internalAuditNote: 'Invalid test',
      customerReplyDraft: 'Refund sent to john@secret.com',
    },
    transaction: SEED_TRANSACTIONS[4], // $249 PENDING
    customer: SEED_CUSTOMERS[0],
    retrievedSops: sampleHits,
  });

  assert.equal(verdict.passed, false);
  assert.ok(verdict.policyViolations.length >= 4);
});

test('computeBm25Scores and reciprocalRankFusion surface matching SOPs accurately', () => {
  const bm25 = computeBm25Scores('duplicate debit settled auto refund $250', SEED_SOPS);
  const fin01 = bm25.get('SOP-FIN-01') ?? 0;
  const ops06 = bm25.get('SOP-OPS-06') ?? 0;
  assert.ok(fin01 > ops06);

  const fused = reciprocalRankFusion(['SOP-FIN-01', 'SOP-FRD-03'], ['SOP-FIN-01', 'SOP-FIN-02']);
  assert.ok((fused.get('SOP-FIN-01') ?? 0) > (fused.get('SOP-FIN-02') ?? 0));
});
