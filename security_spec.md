# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Owner-Only User Progress (`/users/{uid}`)**: A player save profile may only be read, created, or updated by the verified authenticated user whose `request.auth.uid == uid`. Unverified emails and cross-user reads/writes are denied.
2. **No Progress Reset / Timestamp Integrity**: `createdAt` and `ownerId`/`uid` are immutable on updates; `createdAt` on creation and `updatedAt` on mutation must equal `request.time`.
3. **Single-Active-Membership & Relational Team Gate**: Team member documents (`/teams/{teamId}/members/{memberId}`) and team chat messages (`/teams/{teamId}/messages/{messageId}`) require parent `/teams/{teamId}` existence (`exists(...)`) and verified user identity (`uid == request.auth.uid` on create/self-leave). Chat messages are append-only (`allow update: if false`) and limited to current team members (`exists(.../members/$(request.auth.uid))`).
4. **Royal Rumble Weekly Leaderboard Integrity (`/rumbleWeeklyLeaderboard/{weekId}/entries/{uid}`)**: Players may only create/update their own `uid` entry, `points`/`wins`/`bestStreak` must be bounded non-negative numbers, `rewardClaimed` can only transition `false -> true` once (cannot reset `true -> false` to farm rewards), and no PII (`email`, `phone`) is permitted in public team or leaderboard documents.
5. **Default-Deny Catch-All & Strict Size Caps**: Every document path not explicitly matched is denied; all strings, lists, and IDs enforce `^[a-zA-Z0-9_\\-]+$` and strict `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-User Profile Read/Write**: Signed-in user `uid_attacker` reads or writes `/users/uid_victim`. -> `PERMISSION_DENIED`
2. **Unverified Email Write**: Signed-in user with `email_verified: false` writes `/users/uid_self` or `/rumbleWeeklyLeaderboard/2026-W50/entries/uid_self`. -> `PERMISSION_DENIED`
3. **Shadow/Ghost Field Injection**: Payload adds `isAdmin: true` or `freeGraded: 99999` to `/users/{uid}` or `/rumbleWeeklyLeaderboard/...`. -> `PERMISSION_DENIED` (blocked by `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`).
4. **ID Poisoning**: Document creation with 200-char or invalid-char ID `../../evil` or `id_too_long_...`. -> `PERMISSION_DENIED` (blocked by `isValidId()`).
5. **Immutable Owner/CreatedAt Tampering**: Team update attempting to change `ownerId` or `createdAt` on `/teams/{teamId}`. -> `PERMISSION_DENIED`.
6. **Fake Client Timestamp**: Create payload supplying stale `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`.
7. **Unauthorized Team Settings Mutation**: Non-leader member attempting to update `name`, `motto`, or `leaderId` of `/teams/{teamId}`. -> `PERMISSION_DENIED`.
8. **Chat Impersonation**: Member `uid_a` posts message in `/teams/{teamId}/messages/{msgId}` with `senderUid: "uid_b"`. -> `PERMISSION_DENIED`.
9. **Chat Edit/History Rewrite**: Team member attempts `update` on an existing `/teams/{teamId}/messages/{msgId}`. -> `PERMISSION_DENIED`.
10. **Non-Member Chat Injection**: Authenticated non-member attempts to read/post in `/teams/{teamId}/messages/{msgId}`. -> `PERMISSION_DENIED`.
11. **Duplicate Weekly Reward Farm**: Player updates `/rumbleWeeklyLeaderboard/{weekId}/entries/{uid}` setting `rewardClaimed: false` after it was `true`. -> `PERMISSION_DENIED`.
12. **PII Leak / Negative Score Poisoning**: Leaderboard payload injecting `email` field or `points: -500` or 1MB `playerName`. -> `PERMISSION_DENIED`.
