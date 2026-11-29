# TaskFlow — Project Documentation

TaskFlow is a freemium task management MERN application built across the 5 CrunchyCode internship tasks. Each folder represents one milestone, building on the previous one.

---

## Repository Layout

- `task-1/` — Core Tasks REST API (Express, MongoDB/Mongoose, Zod, Pino, Postman)
- `task-2/` — Authentication, Refresh Token Rotation, RBAC & Security Controls
- `task-3/` — Stripe (Test Mode) Checkout, Signed Webhooks, Idempotency, Refunds & Reconciliation
- `task-4/` — Multi-Stage Dockerfiles, Docker Compose, GitHub Actions CI/CD, Metrics & Runbook
- `task-5/` — Full MERN Capstone (React 19 Frontend + Express/MongoDB Backend + Artillery Load Test)

---

## Features & What They Do

### 1. Layered Architecture (`task-1/` to `task-5/`)
Requests move strictly in one direction: `Routes -> Controllers -> Services -> Repositories -> MongoDB`.
- **What this solves**: Keeps HTTP handling, business logic, and database queries separate so changes in one layer do not break the others.

### 2. MongoDB & Mongoose Schema with Indexes (`task-1/` to `task-5/`)
Models live in `src/modules/*/*.model.js` with explicit indexes on common query fields (`ownerId + createdAt`, `status + priority`, `dueDate`, `email`, `jti`, `familyId`, `eventId`) and TTL indexes on token/webhook collections.
- **What this solves**: Prevents slow full-collection scans and automatically cleans up expired tokens and processed webhook records.

### 3. Boundary Request Validation with Zod (`task-1/` to `task-5/`)
Every route runs `validate({ params, query, body })` (`src/middleware/validate.js`) before hitting the controller.
- **What this solves**: Bad ObjectIds, missing fields, and unexpected fields (such as `"role": "ADMIN"` during signup or `"amount": 1` during checkout) are rejected at the API boundary with field-level errors.

### 4. Centralised Error Handling (`task-1/` to `task-5/`)
All thrown errors and async rejections flow into `errorHandler` (`src/middleware/error-handler.js`).
- **What this solves**: Clients always receive one JSON shape (`{ error: { code, message, requestId, details? } }`). Stack traces and database internals stay in server logs only.

### 5. Boot-Time Environment Validation (`task-1/` to `task-5/`)
`src/config/env.js` validates `process.env` with Zod at startup.
- **What this solves**: Missing `MONGODB_URI`, short/identical JWT secrets, or live Stripe keys (`sk_live_*`) abort startup with exit code `1` before bad config reaches traffic.

### 6. Structured JSON Logging & Request Tracing (`task-1/` to `task-5/`)
Pino + Node `AsyncLocalStorage` attach a `requestId` to every log line and echo `X-Request-Id` in responses.
- **What this solves**: You can trace any single request from `request.started` through services/DB to `request.completed` or `request.failed` using one ID.

### 7. Password Hashing & Timing-Safe Login (`task-2/` to `task-5/`)
Passwords are hashed with `bcrypt` (default 12 rounds, max 72 chars). Missing-user logins still run a dummy `bcrypt.compare`.
- **What this solves**: Passwords are never stored or returned in plain text, and login response times do not leak whether an email is registered.

### 8. Short-Lived Access Tokens & Refresh Token Rotation (`task-2/` to `task-5/`)
- Access tokens expire in `15m` (`HS256` pinned) and are kept in memory only on the React frontend (never `localStorage`).
- Refresh tokens (`7d`) are stored in an `httpOnly; SameSite=Strict` cookie and rotated on every `/api/v1/auth/refresh` call.
- **What this solves**: Replaying an already-used refresh token revokes the entire token family, forcing re-login.

### 9. Real Logout, RBAC, Rate Limiting & Account Lockout (`task-2/` to `task-5/`)
- `POST /api/v1/auth/logout` revokes the refresh family and blacklists the active access token `jti`.
- Three roles (`USER`, `MANAGER`, `ADMIN`) and per-user task ownership (`ownerId`) are enforced server-side.
- Auth endpoints use `express-rate-limit` (`429`) and lock accounts for 15 minutes after 5 failed logins (`423`).

### 10. Stripe Test-Mode Checkout, Webhooks, Idempotency & Refunds (`task-3/` to `task-5/`)
- Amounts are looked up server-side from `payment.catalog.js` (`PRO_MONTHLY`, `PRO_YEARLY`); client-supplied amounts are rejected.
- `/api/v1/payments/webhook` receives the raw body before `express.json()`, verifies `Stripe-Signature`, and enforces `eventId` idempotency in `WebhookEventModel`.
- `payment.state.js` enforces legal transitions (`created -> pending -> paid -> refunded`, or `failed`), blocking double-refunds with `409`.
- `npm run reconcile` compares MongoDB orders against Stripe PaymentIntents and reports `STATUS_MISMATCH`, `AMOUNT_MISMATCH`, `MISSING_IN_GATEWAY`, and `MISSING_IN_DB`.

### 11. Docker, CI/CD, Health/Metrics & Runbook (`task-4/`, `task-5/`, `.github/workflows/`)
- Multi-stage Dockerfiles for backend (`< 300 MB`, non-root) and frontend (`< 80 MB`, Nginx proxy) plus `docker-compose.yml` for local parity.
- `.github/workflows/ci.yml` runs lint, tests, and Docker size-budget checks on every PR; `deploy.yml` deploys to `staging` on merge to `main` and requires manual approval for `production`.
- `/health` and `/metrics` expose uptime and 5xx error rate; `task-4/RUNBOOK.md` documents deployment, slow-response triage, and a rehearsed rollback (`1.44s`).

### 12. Full MERN Capstone & Load Test (`task-5/`)
- React 19 + Vite frontend (`task-5/frontend/`) integrated with Auth, Task CRUD, Free (5-task cap) vs Pro (unlimited) plan enforcement, and Stripe billing/refunds.
- Artillery load test (`task-5/load-test/artillery.yml`) configured for 50 concurrent users/sec, plus `FEEDBACK_LOG.md` and `POSTMORTEM.md`.

---

## Quick Start

```bash
# Run Task 5 full stack with Docker Compose
cd task-5
cp backend/.env.example backend/.env
# Fill in secrets in backend/.env (use sk_test_* and whsec_* for Stripe)
docker compose up --build -d
```

- Frontend: `http://localhost:8080`
- Backend health: `http://localhost:3000/health`
- Backend tests: `cd task-5/backend && npm test`
