# LIFE MASTER 7.0 Security Specification (`firestore.rules`)

## 1. Data Invariants
1. **Strict Multi-User Isolation**: Every document inside `/users/{userId}` and its subcollections (`workspace`, `projects`, `documents`, `reports`, `memories`, `conversations`, `auditLogs`) is strictly readable/writable only by `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. **RBAC Privilege Protection**: Only the verified Founder email (`yeuemnhonhieulam4.12@gmail.com`) may bootstrap with `role == 'super_admin'`. Regular users must create accounts with `role == 'user'`. Users may never modify `role`, `uid`, `email`, `dailyAiLimit`, or `createdAt`.
3. **No Cross-User AI / Admin Snooping**: Admins may list/manage account records in `/users/{userId}` (roles and AI quotas), NOT private subcollections (`finance`, `documents`, `reports`, `conversations`, `memories`).
4. **Immutable Audit Trail**: `auditLogs` are append-only from client (`allow update, delete: if false`).
5. **Temporal & Schema Integrity**: Every create/update validates required and allowed keys (`hasAll`, `hasOnly`), string sizes, bounded lists, valid ID regex (`^[a-zA-Z0-9_\-]+$`), and server timestamps (`request.time`).

## 2. The Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Create**: New user creates `/users/attacker` with `role: "super_admin"`.
2. **Privilege Escalation on Update**: Existing user updates `/users/me` with `role: "admin"`.
3. **Unverified Admin Email Spoof**: Caller with `email: "yeuemnhonhieulam4.12@gmail.com"` and `email_verified: false` lists `/users`.
4. **Cross-User Read**: User A reads `/users/userB/documents/doc1`.
5. **Cross-User Write**: User A creates `/users/userB/projects/proj1` with `ownerId: "userA"`.
6. **Shadow Ghost Field**: User A creates `/users/userA/projects/p1` with extra key `isVerified: true`.
7. **ID Poisoning**: User A creates `/users/userA/projects/` with a 200-char ID or invalid chars (`../admin`).
8. **Value Poisoning on Update**: User A updates `/users/userA/memories/m1` setting `content: 12345` or >2000 chars.
9. **Immutable Field Mutation**: User A updates `/users/userA/reports/r1` changing `ownerId` or `createdAt`.
10. **Client-Forged Timestamp**: User A creates `/users/userA/projects/p2` with hardcoded past `createdAt`.
11. **Audit Log Tampering**: User A deletes or modifies `/users/userA/auditLogs/log1`.
12. **Blanket User List Scraping**: Non-admin executes `list` on `/users`.
