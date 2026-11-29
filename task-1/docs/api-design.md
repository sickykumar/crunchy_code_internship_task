# API Design Document — Task Management Service

## 1. Overview & Versioning Strategy

- **Base URL**: `/api/v1`
- **Health Endpoint**: `GET /health` (unversioned, for load balancers & orchestrators)
- **Versioning Strategy**: **URI Path Versioning** (`/api/v1/...`).
  - Breaking changes increment the major version (`/api/v2/...`).
  - Additive, backwards-compatible changes (new optional fields, new endpoints) are released within `v1`.
- **Content-Type**: `application/json; charset=utf-8` for all request and response bodies.
- **Request Tracing**: Every request accepts an optional `X-Request-Id` header (generated as a UUID v4 if omitted) and echoes `X-Request-Id` in the response headers and error payloads.

---

## 2. Standard Response & Error Shapes

### Success Envelope (Single Resource)
```json
{
  "data": {
    "id": "6749a2c1e8b34f0012a4b5c6",
    "title": "Write API design doc",
    "description": "Define endpoints, status codes, and pagination",
    "status": "IN_PROGRESS",
    "priority": "HIGH",
    "dueDate": "2026-12-01T12:00:00.000Z",
    "createdAt": "2026-11-29T06:20:00.000Z",
    "updatedAt": "2026-11-29T06:20:00.000Z"
  }
}
```

### Success Envelope (Paginated Collection)
```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3,
    "hasNext": true,
    "hasPrev": false
  }
}
```

### Error Envelope (Single Consistent Shape)
Never includes stack traces or internal infrastructure details.
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "requestId": "7f9c2d10-3a4b-4c5d-8e9f-0a1b2c3d4e5f",
    "details": [
      {
        "path": "body.title",
        "message": "Title is required"
      }
    ]
  }
}
```

| Error Code | HTTP Status | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | `400` | Request params, query, or body failed schema validation |
| `MALFORMED_JSON` | `400` | Request body is not valid JSON |
| `NOT_FOUND` | `404` | Requested resource or route does not exist |
| `CONFLICT` | `409` | Unique constraint or state conflict |
| `INTERNAL_ERROR` | `500` | Unexpected server error (safe generic message) |

---

## 3. Pagination, Filtering & Sorting Convention

Collection endpoints support:
- `page` (integer, min `1`, default `1`)
- `limit` (integer, min `1`, max `100`, default `20`)
- `sortBy` (enum, resource-specific; for tasks: `createdAt | updatedAt | dueDate | priority`, default `createdAt`)
- `sortOrder` (`asc | desc`, default `desc`)

---

## 4. Resources & Endpoints

### 4.1 Health

#### `GET /health`
- **200 OK**: `{ "status": "ok", "timestamp": "...", "uptime": 12.34 }`
- **503 Service Unavailable**: `{ "status": "degraded", "database": "unreachable" }` (if DB ping fails)

---

### 4.2 Tasks (`/api/v1/tasks`)

#### Task Model
| Field | Type | Constraints |
| --- | --- | --- |
| `id` | `string (ObjectId)` | Primary key, MongoDB ObjectId |
| `title` | `string` | Required, 1–120 chars, trimmed |
| `description` | `string \| null` | Optional, max 2000 chars |
| `status` | `enum` | `TODO` \| `IN_PROGRESS` \| `DONE` (default `TODO`) |
| `priority` | `enum` | `LOW` \| `MEDIUM` \| `HIGH` (default `MEDIUM`) |
| `dueDate` | `ISO 8601 string \| null` | Optional |
| `createdAt` | `ISO 8601 string` | Server-managed |
| `updatedAt` | `ISO 8601 string` | Server-managed |

#### `GET /api/v1/tasks`
List tasks with pagination, filtering, and sorting.
- **Query Params**: `page`, `limit`, `status`, `priority`, `sortBy`, `sortOrder`
- **200 OK**: Paginated list of tasks
- **400 Bad Request**: Invalid query parameters

#### `POST /api/v1/tasks`
Create a new task.
- **Body**: `{ title, description?, status?, priority?, dueDate? }`
- **201 Created**: `{ "data": Task }` + `Location: /api/v1/tasks/:id`
- **400 Bad Request**: Validation failed or malformed JSON

#### `GET /api/v1/tasks/:id`
Fetch a single task by MongoDB ObjectId.
- **Path Params**: `id` (24-char hex ObjectId)
- **200 OK**: `{ "data": Task }`
- **400 Bad Request**: Invalid ObjectId format
- **404 Not Found**: Task does not exist

#### `PATCH /api/v1/tasks/:id`
Partially update an existing task. At least one updatable field must be provided.
- **Path Params**: `id` (24-char hex ObjectId)
- **Body**: `{ title?, description?, status?, priority?, dueDate? }`
- **200 OK**: `{ "data": Task }`
- **400 Bad Request**: Invalid ObjectId or body validation failed
- **404 Not Found**: Task does not exist

#### `DELETE /api/v1/tasks/:id`
Delete a task by MongoDB ObjectId.
- **Path Params**: `id` (24-char hex ObjectId)
- **204 No Content**: Empty body
- **400 Bad Request**: Invalid ObjectId format
- **404 Not Found**: Task does not exist
