# Self-Audit (`task-2`)

This document records security checks run against our own auth implementation (`task-2/src/modules/auth/` and `task-2/src/middleware/`).

---

## Checks Performed

### 1. Token Tampering & Algorithm Confusion (`alg: none`)
- **Attack**: Crafted an unsigned JWT with `{"alg":"none","typ":"JWT"}` and `role: "ADMIN"`, plus a token signed with a different secret and a refresh token replayed in the `Authorization: Bearer` header.
- **Result**: Blocked (`401 UNAUTHORIZED`). `jwt.verify` explicitly enforces `algorithms: ['HS256']`, separate secrets (`JWT_ACCESS_SECRET` vs `JWT_REFRESH_SECRET` enforced at boot), and `payload.type === 'access'`.
- **Test**: `tests/auth.security.test.js` (`rejects tampered tokens, alg:none tokens, and refresh-as-access tokens`).

### 2. Expired / Revoked Refresh Token Reuse
- **Attack**: Used an old refresh token cookie after it had already been rotated via `POST /api/v1/auth/refresh`.
- **Result**: Blocked (`401 UNAUTHORIZED`). `AuthService.refresh` detects that the `jti` is already `revoked: true` and immediately revokes the entire `familyId`, invalidating the attacker's token and the legitimate session's latest token.
- **Test**: `tests/auth.security.test.js` (`rotates refresh tokens and revokes entire family on reuse`).

### 3. Role Escalation via Request Body & IDOR
- **Attack**: Sent `"role": "ADMIN"` in `POST /api/v1/auth/register`, and attempted to read/delete another user's task (`GET /api/v1/tasks/:id`, `DELETE /api/v1/tasks/:id`) as a `USER` and `MANAGER`.
- **Result**: Blocked (`400 VALIDATION_ERROR` on registration due to `.strict()` Zod schema; `403 FORBIDDEN` on cross-user task access).
- **Test**: `tests/auth.security.test.js` (`enforces RBAC (USER, MANAGER, ADMIN) and prevents IDOR on tasks`).

### 4. Timing-Based User Enumeration on Login
- **Attack**: Compared login behavior for non-existent emails vs existing emails with a wrong password.
- **Initial Gap Found**: Returning immediately when `userDoc` is `null` skips `bcrypt.compare`, making non-existent email responses noticeably faster (~1ms vs ~250ms).
- **Fix Applied**: When `userDoc` is `null`, `AuthService.login` executes `bcrypt.compare(password, DUMMY_PASSWORD_HASH)` before returning `401 Invalid email or password`.

### 5. Logout Invalidation Gap (Access Token Lifetime)
- **Attack**: Logged out via `POST /api/v1/auth/logout`, then replayed the still-unexpired short-lived access token against `GET /api/v1/auth/me`.
- **Fix Applied**: `logout` revokes the refresh token family **and** writes the access token's `jti` to `TokenBlacklistModel` (with a MongoDB TTL index matching `exp`), and `verifyAccessToken` checks the blacklist on every request.
- **Test**: `tests/auth.security.test.js` (`invalidates both refresh family and access token on logout`).

### 6. Known Limitations / Tradeoffs
- **In-memory rate limiting**: `express-rate-limit` uses the default in-memory store, which is sufficient for a single instance; multi-instance deployments (Task 4+) would need a shared store (e.g. Redis).
- **Account lockout window**: 5 failed attempts lock the account for 15 minutes (`423 ACCOUNT_LOCKED`). An admin unlock endpoint is not yet implemented; the lock expires automatically after 15 minutes.
