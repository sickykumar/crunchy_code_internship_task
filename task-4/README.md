# Task 4 — Docker, CI/CD, Monitoring & Runbook

Containerized TaskFlow stack with multi-stage Dockerfiles, local `docker-compose` parity, GitHub Actions CI + staged deployment, health/metrics endpoints, and an operational runbook.

## Image Size Budgets

- **Backend** (`backend/Dockerfile`): `< 300 MB` (actual: `289 MB`, Node 24 Alpine, prod deps only, non-root `node` user)
- **Frontend** (`frontend/Dockerfile`): `< 80 MB` (actual: `73.6 MB`, Nginx 1.27 Alpine serving static HTML + API proxy)

## Local Parity (Docker Compose)

```bash
cp backend/.env.example backend/.env
# Fill in JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, STRIPE_SECRET_KEY (sk_test_*), STRIPE_WEBHOOK_SECRET (whsec_*)
docker compose up --build -d
```

- Frontend: `http://localhost:8080`
- Backend health: `http://localhost:3000/health`
- Backend metrics: `http://localhost:3000/metrics`

## CI/CD Workflows (`.github/workflows/`)

- `ci.yml` — runs syntax check, Vitest suite, and Docker image size-budget checks on every PR and push to `main`
- `deploy.yml` — auto-deploys to `staging` on merge to `main`, then waits for manual approval in the GitHub `production` environment before promoting

See `RUNBOOK.md` for deployment, rollback timings, slow-response triage, and alerting setup.
