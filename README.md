# TaskFlow — Project Documentation

TaskFlow is a freemium task management backend (and upcoming full-stack app) built across the 5 CrunchyCode internship tasks. Each folder represents one milestone, building on the previous one.

---

## Repository Layout

- `task-1/` — Core Tasks REST API (Express, MongoDB/Mongoose, Zod, Pino, Postman)
- `task-2/` — Authentication, Refresh Token Rotation, RBAC & Security Controls
- `task-3/` — Stripe (Test Mode) Subscriptions & Webhooks *(upcoming)*
- `task-4/` — Docker & GitHub Actions CI/CD *(upcoming)*
- `task-5/` — Full-Stack Capstone *(upcoming)*

---

## Features & What They Do

### 1. Layered Architecture (`task-1/`, `task-2/`)
Requests move strictly in one direction: `Routes -> Controllers -> Services -> Repositories -> MongoDB`.
- **What this solves**: Keeps HTTP handling, business logic, and database queries separate. If you swap a database query or change a status code, you only touch one layer without breaking the rest of the app.

### 2. MongoDB & Mongoose Schema with Indexes (`task-1/`, `task-2/`)
Models live in `src/modules/*/*.model.js` with explicit indexes on common query fields (`ownerId + createdAt`, `status + priority`, `dueDate`, `email`, `jti`, `familyId`) and TTL indexes on token collections.
- **What this solves**: Prevents slow full-collection scans as data grows and automatically deletes expired refresh/blacklisted tokens from MongoDB without needing a manual cleanup job.

### 3. Boundary Request Validation with Zod (`task-1/`, `task-2/`)
Every route runs `validate({ params, query, body })` (`src/middleware/validate.js`) before hitting the controller.
- **What this solves**: Bad ObjectIds, missing fields, invalid emails, or unexpected fields (like someone sending `"role": "ADMIN"` during signup) are rejected immediately at the API boundary with clear field-level errors.

### 4. Centralised Error Handling (`task-1/`, `task-2/`)
All thrown errors and async rejections flow into `errorHandler` (`src/middleware/error-handler.js`).
- **What this solves**: Clients always get one predictable JSON shape (`{ error: { code, message, requestId, details? } }`). Stack traces and database internals are logged on the server but never exposed to the client.

### 5. Boot-Time Environment Validation (`task-1/`, `task-2/`)
`src/config/env.js` parses and validates `process.env` using Zod when the server starts.
- **What this solves**: If `MONGODB_URI` is missing, `JWT_ACCESS_SECRET` is under 32 characters, or access and refresh secrets are identical, the server refuses to boot with exit code `1` instead of failing later in production.

### 6. Structured JSON Logging & Request Tracing (`task-1/`, `task-2/`)
`src/middleware/request-id.js` and `src/lib/logger.js` use Pino + Node's `AsyncLocalStorage` to attach a unique `requestId` to every log line for a request and echo `X-Request-Id` in the response header.
- **What this solves**: When an error or slow request happens, you can search logs by one `requestId` and trace every step from `request.started` through the service layer to `request.completed` or `request.failed`.

### 7. Password Hashing & Timing-Safe Login (`task-2/`)
Passwords are hashed with `bcrypt` (default cost factor `12`, max input 72 chars) in `src/modules/auth/auth.service.js`. When a user logs in with an email that doesn't exist, the service still runs a dummy `bcrypt.compare`.
- **What this solves**: Passwords are never stored or returned in plain text, and attackers cannot tell whether an email is registered by measuring how fast the login endpoint responds.

### 8. Short-Lived Access Tokens & Refresh Token Rotation (`task-2/`)
- Access tokens expire quickly (`15m`) and are signed with `JWT_ACCESS_SECRET` (`HS256` pinned).
- Refresh tokens (`7d`) are signed with a separate `JWT_REFRESH_SECRET` and stored in an `httpOnly; SameSite=Strict` cookie (never `localStorage`).
- **What this solves**: Calling `POST /api/v1/auth/refresh` issues a new refresh token and marks the old one as revoked. If an attacker replays an already-used refresh token, the server detects the reuse and revokes the entire token family, forcing re-login.

### 9. Real Logout via Family Revocation & Access Blacklist (`task-2/`)
`POST /api/v1/auth/logout` revokes the refresh token family in MongoDB, clears the `httpOnly` cookie, and records the active access token's `jti` in `TokenBlacklistModel` until its expiry.
- **What this solves**: Logging out actually invalidates both the refresh cookie and the remaining minutes of the access token, instead of leaving the access token usable until it expires.

### 10. Server-Side RBAC & Ownership Checks (`task-2/`)
Three roles are enforced on the server via `authorize(...)` and `TaskService`:
- `USER` — can only view, create, update, and delete their own tasks (`ownerId` always comes from the verified JWT, never `req.body`)
- `MANAGER` — can view and update all tasks, but cannot delete other users' tasks or access admin user routes
- `ADMIN` — full access including listing users (`GET /api/v1/auth/users`), changing roles (`PATCH /api/v1/auth/users/:id/role`), and deleting any task
- **What this solves**: Prevents IDOR (accessing another user's task by guessing its ID) and privilege escalation.

### 11. Rate Limiting & Account Lockout (`task-2/`)
Auth endpoints (`/register`, `/login`, `/refresh`) are protected by `express-rate-limit` (`429 RATE_LIMITED`), and 5 consecutive wrong passwords lock the account for 15 minutes (`423 ACCOUNT_LOCKED`).
- **What this solves**: Stops brute-force password guessing and credential stuffing attacks at both the IP and account level.

---

## Quick Start

### Task 1 (Tasks API)
```bash
cd task-1
npm install
cp .env.example .env
npm test
npm run dev
```

### Task 2 (Auth, RBAC & Security)
```bash
cd task-2
npm install
cp .env.example .env
# Set MONGODB_URI, JWT_ACCESS_SECRET (32+ chars), and JWT_REFRESH_SECRET (32+ chars) in .env
npm test
npm run dev
```
