# CrunchyCode Node Backend — Task Management API

A layered **Node.js (JavaScript ESM) + Express + MongoDB (Mongoose)** backend built with clean separation of concerns, boundary validation, centralised error handling, boot-time config validation, and request-ID log tracing.

---

## Architecture

Dependencies point strictly one way:

```text
Routes  ──▶  Controllers  ──▶  Services  ──▶  Repositories  ──▶  MongoDB (Mongoose)
  │
  └─ Zod boundary validation (params, query, body)
```

| Layer | Responsibility |
| --- | --- |
| **Routes** (`src/modules/tasks/task.routes.js`) | HTTP method/path wiring and Zod validation middleware |
| **Controllers** (`src/modules/tasks/task.controller.js`) | Extracts validated input, calls service, formats HTTP response |
| **Services** (`src/modules/tasks/task.service.js`) | Business rules, pagination metadata, domain errors & logs |
| **Repositories** (`src/modules/tasks/task.repository.js`) | Database queries via Mongoose `TaskModel` |

---

## Tech Stack

- **Runtime**: Node.js (ESM)
- **Framework**: Express 4
- **Database & ODM**: MongoDB + Mongoose 8 (with indexed schema)
- **Validation**: Zod (request boundaries & boot environment config)
- **Logging**: Pino (structured JSON logs + `AsyncLocalStorage` `requestId` tracing)
- **Testing**: Vitest + Supertest

---

## Getting Started

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and set your MongoDB connection string:
```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes | — | MongoDB URI (`mongodb://...` or `mongodb+srv://...`) |
| `PORT` | No | `3000` | HTTP server port (`1–65535`) |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production` |
| `LOG_LEVEL` | No | `info` | Pino log level |
| `CORS_ORIGIN` | No | `*` | Allowed CORS origin |

> The server validates all environment variables at startup (`src/config/env.js`) and refuses to boot (exit code `1`) if required config is missing or invalid.

### 3. Run the server
```bash
# Development (auto-restart on file changes)
npm run dev

# Production
npm start
```

### 4. Run tests
```bash
npm test
```

---

## API Documentation & Postman Collection

- **API Design Document**: [`docs/api-design.md`](./docs/api-design.md) — resources, endpoints, status codes, `/api/v1` versioning strategy, pagination convention, and error shape.
- **Postman Collection**: [`postman/collection.json`](./postman/collection.json) — ready-to-import collection covering both **success paths** and **failure paths** (`400`, `404`, malformed JSON).

### Endpoints Summary

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Service & database health check |
| `GET` | `/api/v1/tasks` | List tasks (paginated, filterable, sortable) |
| `POST` | `/api/v1/tasks` | Create a new task |
| `GET` | `/api/v1/tasks/:id` | Get a task by MongoDB ObjectId |
| `PATCH` | `/api/v1/tasks/:id` | Partially update a task |
| `DELETE` | `/api/v1/tasks/:id` | Delete a task |

---

## Project Structure

```text
├── docs/
│   └── api-design.md
├── postman/
│   └── collection.json
├── src/
│   ├── config/
│   │   └── env.js
│   ├── lib/
│   │   ├── db.js
│   │   ├── errors.js
│   │   └── logger.js
│   ├── middleware/
│   │   ├── error-handler.js
│   │   ├── request-id.js
│   │   └── validate.js
│   ├── modules/
│   │   └── tasks/
│   │       ├── task.controller.js
│   │       ├── task.model.js
│   │       ├── task.repository.js
│   │       ├── task.routes.js
│   │       ├── task.schemas.js
│   │       └── task.service.js
│   ├── app.js
│   └── server.js
├── tests/
│   ├── config.test.js
│   └── tasks.api.test.js
├── .env.example
├── .gitignore
└── package.json
```
