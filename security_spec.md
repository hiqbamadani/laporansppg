# Security Specification — Laporan SPPG

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and is readable/writable strictly by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. `ownerId` is strictly equal to `request.auth.uid` on create and immutable on update.
3. `createdAt` must equal `request.time` on create and is immutable on update. `updatedAt` must equal `request.time` on both create and update.
4. No arbitrary shadow fields are permitted: `keys().hasAll(...) && keys().hasOnly(...)` on create, and explicit `affectedKeys().hasOnly(...)` on update.
5. Every string field is strictly bounded in `.size()`, every document ID path parameter matches `isValidId()`, and every numeric amount/percentage is strictly bounded and non-negative (`percentage` in `[0, 100]`, `amount > 0` for transfers/adjustments, `pmCount >= 0`).
6. Relational integrity on create:
   - `allocations` must reference an existing `kitchenId` and `recipientId` under `/users/{userId}`.
   - `dailyEntries` must reference an existing `kitchenId` under `/users/{userId}`.
   - `transfers` must reference an existing `recipientId` under `/users/{userId}`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-user read/write**: User B reads or writes `/users/userA/transfers/t1`.
2. **Shadow field injection (create)**: `{ ownerId: uid, ..., isAdmin: true }`.
3. **Shadow field injection (update)**: Updating `amount` plus extra key `verifiedBySystem: true`.
4. **Owner spoofing**: Creating a `DailyEntry` with `ownerId: "victimUid"`.
5. **Owner hijack on update**: Changing `ownerId` from `uid` to `"otherUid"`.
6. **Client timestamp forgery**: Setting `createdAt` to a historical timestamp instead of `serverTimestamp()`.
7. **ID poisoning**: Document ID containing spaces, slashes, or >128 chars.
8. **Negative transfer amount**: `TransferLog` with `amount: -50000`.
9. **Out-of-range percentage**: `Allocation` with `percentage: 150`.
10. **Invalid entryType enum**: `TransferLog` with `entryType: "delete_all"`.
11. **Oversized string DoS**: `Recipient` with `notes` of 2,000 characters.
12. **Unverified email access**: Request with `email_verified: false`.
