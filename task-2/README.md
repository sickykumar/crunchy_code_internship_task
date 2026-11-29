# Task 2 — Auth & RBAC

Adds JWT authentication, refresh token rotation (`httpOnly` cookie), logout invalidation, RBAC (`USER`, `MANAGER`, `ADMIN`), rate limiting, and account lockout to the TaskFlow API.

## Setup

```bash
npm install
cp .env.example .env
```

Set `MONGODB_URI`, `JWT_ACCESS_SECRET` (min 32 chars), and `JWT_REFRESH_SECRET` (min 32 chars, different from access secret) in `.env`.

## Commands

```bash
npm run dev    # start with auto-reload
npm start      # start normally
npm test       # run config, auth/security, and task tests
```

## Auth Endpoints (`/api/v1/auth`)

- `POST /register` — create account (`USER` role), returns `accessToken` + `httpOnly` `refreshToken` cookie
- `POST /login` — authenticate, locks account for 15 min after 5 failed attempts
- `POST /refresh` — rotates refresh token; revokes token family on reuse
- `POST /logout` — revokes refresh family and blacklists current access token `jti`
- `GET /me` — current user profile (authenticated)
- `GET /users` — list users (`ADMIN` only)
- `PATCH /users/:id/role` — change user role (`ADMIN` only)

## Audits

- `SELF_AUDIT.md` — security checks and fixes on this codebase
- `AUDIT.md` — findings for the provided flawed implementation
