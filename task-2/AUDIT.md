# Security Audit — Flawed Reference Implementation (`src/examples/flawed-auth.js`)

This audit documents three vulnerabilities in the flawed reference implementation (`src/examples/flawed-auth.js`), their impact, and the fixes implemented in our production auth module (`src/modules/auth/`). Verification tests live in `tests/audit.comparison.test.js` (flawed behavior) and `tests/auth.security.test.js` (fixed behavior).

---

## Vulnerability 1: Privilege Escalation via Request Body (Mass Assignment)
- **Location**: `src/examples/flawed-auth.js` (`POST /register`)
- **Mechanics**: The handler destructures `role` directly from `req.body` and stores it on the user record, allowing any unauthenticated caller to register with `"role": "ADMIN"`.
- **Impact**: Complete authentication/authorization bypass — any external user can self-assign administrative privileges.
- **Fix (in `src/modules/auth/auth.schemas.js` & `auth.repository.js`)**:
  - `registerBodySchema` uses Zod `.strict()` and only accepts `name`, `email`, and `password` (unknown keys like `role` return `400 VALIDATION_ERROR`).
  - `AuthRepository.createUser` hardcodes `role: 'USER'`; role changes are restricted to `ADMIN`-only `PATCH /api/v1/auth/users/:id/role`.

---

## Vulnerability 2: Token Tampering & `alg: none` Bypass (`jwt.decode` vs `jwt.verify`)
- **Location**: `src/examples/flawed-auth.js` (`GET /me`)
- **Mechanics**: The endpoint calls `jwt.decode(token)` instead of `jwt.verify(...)`, which parses the base64 payload without verifying the cryptographic signature or signing algorithm. An unsigned token with `{"alg":"none"}` and `{"role":"ADMIN"}` is accepted.
- **Impact**: Any attacker can forge arbitrary identities and roles without knowing the signing secret.
- **Fix (in `src/modules/auth/auth.service.js` & `src/config/env.js`)**:
  - `verifyAccessToken` calls `jwt.verify(token, JWT_ACCESS_SECRET, { algorithms: ['HS256'] })`, validates `payload.type === 'access'`, and checks `TokenBlacklistModel`.
  - Secrets are required to be at least 32 characters via boot-time env validation and are never committed to the repository.

---

## Vulnerability 3: Stateless Refresh Token Replay (No Rotation or Revocation)
- **Location**: `src/examples/flawed-auth.js` (`POST /refresh`)
- **Mechanics**: Refresh tokens are verified purely statelessly without database tracking, rotation, or family revocation. A stolen or logged-out refresh token can be replayed repeatedly until expiry.
- **Impact**: Compromised refresh tokens cannot be revoked on logout or detected when replayed.
- **Fix (in `src/modules/auth/auth.service.js` & `refresh-token.model.js`)**:
  - Refresh tokens are stored in an `httpOnly; SameSite=Strict` cookie and tracked in MongoDB by `jti` and `familyId`.
  - `POST /api/v1/auth/refresh` rotates the token on every use; replaying a previously used `jti` immediately revokes the entire `familyId`.
  - `POST /api/v1/auth/logout` revokes the refresh family and blacklists the active access token `jti`.
