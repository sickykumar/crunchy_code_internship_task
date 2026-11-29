# Task 5 — TaskFlow Capstone (MERN)

Full-stack TaskFlow application combining:
- **Backend** (`backend/`): Node.js (ESM), Express, MongoDB (Mongoose), JWT auth + refresh rotation, RBAC, Stripe (Test Mode) checkout/webhooks/refunds, `/health`, and `/metrics`. Free users can create up to 5 tasks; upgrading to Pro unlocks unlimited tasks.
- **Frontend** (`frontend/`): React 19 + Vite SPA storing the short-lived access token in memory only and using `httpOnly` refresh cookies.
- **Deployment** (`docker-compose.yml` + `.github/workflows/`): Multi-stage Dockerfiles, CI checks, and staging -> manual production promotion.
- **Load Test** (`load-test/artillery.yml`): 50 concurrent users scenario.

## Run Locally (Docker Compose)

```bash
cp backend/.env.example backend/.env
# Fill in secrets in backend/.env (use sk_test_* and whsec_* for Stripe)
docker compose up --build -d
```

- App: `http://localhost:8080`
- Backend health: `http://localhost:3000/health`

## Run Tests & Load Test

```bash
# Backend unit/API tests
cd backend && npm test

# Frontend production build
cd frontend && npm install && npm run build

# 50-user load test (with backend running)
npx artillery run load-test/artillery.yml
```
