# TaskFlow Operational Runbook

Written for an engineer on-call who has never seen this project before.

---

## 1. Environments & Architecture

- **CI**: `.github/workflows/ci.yml` — runs syntax check, Vitest suite, and Docker image size-budget checks on every PR and push to `main`.
- **Staging**: Auto-deploys on merge to `main` via `.github/workflows/deploy.yml` (`deploy-staging` job), then polls `$STAGING_URL/health`.
- **Production**: Manual promotion gate (`promote-production` job in `deploy.yml`, protected by GitHub Environment `production` required reviewers).
- **Secrets**: Stored in GitHub Environment Secrets (`STAGING_DEPLOY_HOOK_URL`, `PROD_DEPLOY_HOOK_URL`) and the hosting platform's secret store (`MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`). Never baked into Docker images or committed to Git.

### Image Size Budgets (Verified Locally)
| Image | Budget | Measured Size |
| --- | --- | --- |
| `taskflow-backend:v1.0.0` | `< 300 MB` | `289 MB` |
| `taskflow-frontend:v1.0.0` | `< 80 MB` | `73.6 MB` |

---

## 2. How to Deploy

1. Open a Pull Request against `main`. Merge is blocked if `ci.yml` (`lint-and-test` or `docker-build`) fails.
2. Merge the PR into `main`.
3. GitHub Actions automatically runs `deploy-staging` and verifies `GET $STAGING_URL/health` returns `200`.
4. Smoke-test staging (`/health`, `/metrics`, login, task CRUD).
5. In GitHub Actions, open the workflow run and click **Review deployments -> Approve** on `production` to run `promote-production`.

---

## 3. How to Roll Back (Target: < 5 Minutes)

### Option A: GitHub Actions Re-Deploy of Previous Commit
1. Find the last known-good commit SHA on `main` (`git log -n 5 --oneline`).
2. Go to **GitHub Actions -> Deploy (Staging -> Production) -> Run workflow**.
3. Enter the good SHA in `rollback_ref` and run.
4. Approve `production` promotion once staging `/health` is green.

### Option B: Container / Platform Rollback
```bash
# Re-point container to previous known-good tag (e.g., v1.0.0)
docker rm -f taskflow-backend
docker run -d --name taskflow-backend -p 3000:3000 --env-file ./backend/.env taskflow-backend:v1.0.0
curl -fsS http://localhost:3000/health
```

### Rehearsed Rollback Log (2026-11-29)
- **Scenario**: Deployed broken container (`FORCE_UNHEALTHY=true`) to local staging (`localhost:3001`).
- **Detection**: `GET /health` immediately returned `503` (`{ "status": "unhealthy", "reason": "simulated_failure" }`).
- **Action**: Replaced container with known-good `taskflow-backend:v1.0.0` image and polled `/health` until `200 OK`.
- **Measured Time to Recovery**: **1.44 seconds (`1438 ms`)** — well under the 5-minute target.

---

## 4. Monitoring & Alerts

- **Uptime Check (UptimeRobot / BetterStack)**:
  - URL: `https://<host>/health`
  - Interval: every `60s`
  - Alert rule: trigger email/Slack/SMS alert if status != `200` for 2 consecutive checks.
- **Error-Rate Check**:
  - URL: `https://<host>/metrics`
  - Returns `{ totalRequests, error5xxCount, errorRatePercent, uptimeSeconds }`.
  - Alert if `errorRatePercent > 5` over a 5-minute window.
- **Container Auto-Restart**:
  - `Dockerfile` defines `HEALTHCHECK` against `http://127.0.0.1:3000/health` every `15s` (3 retries).
  - `docker-compose.yml` sets `restart: unless-stopped` so unhealthy/crashed containers are restarted automatically.

---

## 5. What to Check When It's Slow

1. **Check `/health` and `/metrics`**:
   - Is `database` `"connected"`? Is `errorRatePercent` spiking?
2. **Trace slow requests in JSON logs**:
   - Filter structured Pino logs for high `durationMs` and group by `requestId` to see whether time was spent in DB queries, bcrypt, or external Stripe calls.
3. **Check MongoDB**:
   - Verify Atlas/container CPU & connections, and confirm indexes exist (`TaskModel` and `OrderModel` indexes).
4. **Check Stripe latency / timeouts**:
   - `StripeGateway` uses a `10s` timeout and `2` retries. Look for `payment.checkout_gateway_failed` in logs.
5. **Check container resources**:
   - Run `docker stats` (or platform metrics) for CPU throttling or memory pressure.

---

## 6. Who to Call (Escalation)

| Role | Contact | When to Escalate |
| --- | --- | --- |
| Primary On-Call (Backend) | Sicky Kumar (`@sickykumar`) | `/health` 503, 5xx > 5%, failed deploy |
| Secondary / Database | Platform Admin / MongoDB Atlas Owner | `database: unreachable`, connection pool exhaustion |
| Payments / Stripe | Stripe Dashboard (`test` mode) / Billing Owner | Webhook signature errors or reconciliation mismatches |
