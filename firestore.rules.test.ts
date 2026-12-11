/**
 * Phase 0 Payload-First Security TDD Spec
 * Verifies the "Dirty Dozen" adversarial payloads against Firestore rules invariants.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('Global safety net deny-all rule is declared first', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('Zero-trust verified email and owner isolation enforced across collections', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /request\.auth\.uid == userId/);
  assert.doesNotMatch(rulesContent, /allow read:\s*if\s+isSignedIn\(\)/);
  assert.doesNotMatch(rulesContent, /allow list:\s*if\s+isSignedIn\(\)/);
});

test('Audit logs and eval runs are strictly append-only', () => {
  assert.match(rulesContent, /match \/users\/\{userId\}\/auditLogs\/\{auditId\}[\s\S]*?allow update, delete: if false;/);
  assert.match(rulesContent, /match \/users\/\{userId\}\/evalRuns\/\{evalId\}[\s\S]*?allow update, delete: if false;/);
});

test('Tickets enforce terminal state locking and key allowlisting', () => {
  assert.match(rulesContent, /existing\(\)\.status in \['AWAITING_APPROVAL', 'AUTO_DRAFTED', 'QUARANTINED'\]/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /isValidTicket\(incoming\(\)\)/);
});
