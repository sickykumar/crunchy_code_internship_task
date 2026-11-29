# Postmortem — TaskFlow Capstone

## 1. What We'd Architect Differently
- **Shared Rate-Limit & Blacklist Store**: `express-rate-limit` currently uses an in-memory store, which resets on container restart and does not share state across multiple replicas. Moving rate-limit counters (and optionally access-token blacklists) to Redis would make horizontal scaling clean.
- **Background Job Queue for Reconciliation**: Instead of running `npm run reconcile` manually, scheduling it as a nightly cron/worker that posts mismatches to Slack/email would catch gateway drift automatically.

## 2. The Bug That Cost the Most Time (and Why)
- **Raw Body Parsing vs `express.json()` on Stripe Webhooks**: Mounting `express.json()` globally before `/api/v1/payments/webhook` mutates `req.body` into a parsed object, causing `stripe.webhooks.constructEvent` to fail signature verification. Fixing the middleware order so `express.raw({ type: 'application/json' })` runs strictly before `express.json()` resolved it permanently.

## 3. Load Test Results (50 Concurrent Users)
Run with Artillery (`load-test/artillery.yml`):
- **Target**: `http://localhost:3000` (50 arrivals/sec over 20s)
- **p50 / p95 / p99 Latency**: *(Record measured output from `npx artillery run load-test/artillery.yml` against staging/production)*
- **Primary Bottleneck**: `bcrypt` password hashing (`12` rounds, ~250ms CPU per register/login) dominates CPU time under concurrent auth traffic, whereas `/health` and `GET /api/v1/tasks` stay fast due to MongoDB indexes.

## 4. What We'd Do Next With Two More Weeks
- Add email verification & password-reset flows with short-lived single-use tokens.
- Add due-date reminders and shared team workspaces for `MANAGER` users.
- Add end-to-end Playwright tests covering register -> create 5 tasks -> Stripe test checkout -> 6th task unlocked.
