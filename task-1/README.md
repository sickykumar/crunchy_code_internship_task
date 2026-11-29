# Task 1 — Tasks API

REST API for managing tasks, built with Node.js (ESM), Express, MongoDB (Mongoose), Zod, and Pino.

## Structure

Requests flow one way: `routes -> controllers -> services -> repositories -> MongoDB`.

- `src/config/env.js` — validates `.env` on startup and exits if anything required is missing
- `src/middleware/request-id.js` — attaches `X-Request-Id` to every request and log entry
- `src/middleware/validate.js` — validates params, query, and body with Zod
- `src/middleware/error-handler.js` — formats all errors into one JSON shape without leaking stack traces
- `src/modules/tasks/` — Task model (with indexes), Zod schemas, repository, service, controller, and routes

## Setup

```bash
npm install
cp .env.example .env
```

Update `MONGODB_URI` in `.env` with your local or Atlas connection string.

| Variable | Required | Default |
| --- | --- | --- |
| `MONGODB_URI` | Yes | — |
| `PORT` | No | `3000` |
| `NODE_ENV` | No | `development` |
| `LOG_LEVEL` | No | `info` |
| `CORS_ORIGIN` | No | `*` |

## Commands

```bash
npm run dev    # start with auto-reload
npm start      # start normally
npm test       # run unit and API tests
```

## Endpoints

Base path: `/api/v1`

- `GET /health` — server & DB status
- `GET /api/v1/tasks` — list tasks (`page`, `limit`, `status`, `priority`, `sortBy`, `sortOrder`)
- `POST /api/v1/tasks` — create a task
- `GET /api/v1/tasks/:id` — get a task by ID
- `PATCH /api/v1/tasks/:id` — update a task
- `DELETE /api/v1/tasks/:id` — delete a task

More details in `docs/api-design.md`. A Postman collection covering both valid and invalid requests is in `postman/collection.json`.

