# Postmortem — TaskFlow Capstone

## 1. What We'd Architect Differently
- **Shared Rate-Limit & Blacklist Store**: `express-rate-limit` currently uses an in-memory store, which resets on container restart and does not share state across multiple replicas. Moving rate-limit counters (and optionally access-token blacklists) to Redis would make horizontal scaling clean.
- **Background Job Queue for Reconciliation**: Instead of running `npm run reconcile` manually, scheduling it as a nightly cron/worker that posts mismatches to Slack/email would catch gateway drift automatically.

## 2. The Bug That Cost the Most Time (and Why)
- **Raw Body Parsing vs `express.json()` on Stripe Webhooks**: Mounting `express.json()` globally before `/api/v1/payments/webhook` mutates `req.body` into a parsed object, causing `stripe.webhooks.constructEvent` to fail signature verification. Fixing the middleware order so `express.raw({ type: 'application/json' })` runs strictly before `express.json()` resolved it permanently.

## 3. Load Test Results (50 Concurrent Users/sec)
Run with Artillery (`npx artillery run task-5/load-test/artillery.yml`) against `http://localhost:3000`:
- **Volume**: `1,000` virtual users (`50/sec` over `20s`), `2,030` total HTTP requests (`105 req/sec`), `0` 5xx errors.
- **Status Codes**: `1,015` x `200`, `30` x `201`, `985` x `429` (`authRateLimiter` capped at 15 auth requests per IP).
- **2xx Latency**: `min: 1 ms`, `p50: 2 ms`, `p95: 4 ms`, `p99: 257.3 ms`, `max: 666 ms`.
- **Bottlenecks Found**:
  1. `bcrypt` (12 rounds) CPU cost on `POST /api/v1/auth/register` drives the `p99` spike (`257.3 ms` vs `2 ms` median for `/health` and indexed `GET /api/v1/tasks`).
  2. Single-IP `express-rate-limit` (`15 req/15m`) throttles users sharing one NAT IP under load.

## 4. What We'd Do Next With Two More Weeks
- Add email verification & password-reset flows with short-lived single-use tokens.
- Add due-date reminders and shared team workspaces for `MANAGER` users.
- Add end-to-end Playwright tests covering register -> create 5 tasks -> Stripe test checkout -> 6th task unlocked.
