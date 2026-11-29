# TaskFlow — CrunchyCode Internship Project

A 5-task progressive backend & full-stack project (**TaskFlow** — Freemium Task Manager SaaS with **Stripe Test Mode** payments), built task by task.

## Roadmap

| Task | Folder | Focus | Status |
| --- | --- | --- | --- |
| **Task 1** | [`task-1/`](./task-1) | **The Node backend, done properly** — Layered Express + MongoDB (Mongoose) Tasks API, Zod validation, centralised error handling, boot config validation, Pino `requestId` logs, API design doc, Postman collection | Done |
| **Task 2** | `task-2/` | **Auth done right, then attacked** — User signup/login, password hashing, JWT/refresh tokens, per-user task ownership (IDOR protection), security hardening | Pending |
| **Task 3** | `task-3/` | **Payments, and everything that goes wrong** — Free vs Pro plan using **Stripe (Test Mode)** checkout, webhook signature verification, idempotency, failure handling | Pending |
| **Task 4** | `task-4/` | **Deploy like a team, not a person** — Docker, GitHub Actions CI/CD, health checks, production deployment | Pending |
| **Task 5** | `task-5/` | **Capstone — a product with real users** — Complete product with frontend + backend + auth + Stripe payments | Pending |

## Quick Start (Task 1)

```bash
cd task-1
npm install
cp .env.example .env
npm test
npm run dev
```
