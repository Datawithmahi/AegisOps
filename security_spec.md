# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document lives under `/users/{userId}/...` and is strictly isolated to the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. Every document enforces `data.ownerId == request.auth.uid` on create and `incoming().ownerId == existing().ownerId` on update.
3. Terminal ticket states (`RESOLVED`, `REJECTED`, `QUARANTINED`) cannot transition back to `AWAITING_APPROVAL` or `AUTO_DRAFTED` via client writes.
4. `auditLogs` and `evalRuns` are append-only (`allow update, delete: if false`).
5. Raw unmasked PII (`cardNumber`, `ssn`, `email`) is never stored inside `tickets.maskedBody` or `customers`.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1/tickets/t1`.
2. Cross-tenant read/list on `/users/u2/tickets` while signed in as `u1`.
3. Unverified email (`email_verified: false`) attempting `create` on `/users/u1/tickets/t1`.
4. Identity spoofing: `u1` creating `/users/u1/tickets/t1` with `ownerId: "u2"`.
5. Shadow field injection: `u1` adding ghost key `isAdminApproved: true` to a ticket payload.
6. ID poisoning: `u1` creating a document with ID containing spaces/path chars or > 128 chars.
7. Mutating immutable `ownerId` or `createdAt` on ticket `update`.
8. Mutating a terminal `RESOLVED` ticket back to `AWAITING_APPROVAL`.
9. Updating an immutable `auditLogs` document.
10. Deleting an `auditLogs` document.
11. Injecting oversized `maskedBody` (> 6000 chars) to cause Denial of Wallet.
12. Passing an oversized `citedSopIds` array (> 10 elements) or non-string first element.
