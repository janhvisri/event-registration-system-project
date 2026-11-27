# API Reference

The backend is an Express/MongoDB JSON API mounted at `/api`.

- Local API base URL: `http://localhost:5000/api`
- Frontend default: `/api`
- Set `VITE_API_URL` in the frontend environment to override the API base URL.
- JSON request and response content type: `application/json`
- Protected endpoints accept `Authorization: Bearer <token>`
- CSV imports accept JSON or raw CSV text; CSV exports return `text/csv`

## Authentication

All protected endpoints require a valid JWT. Organizer endpoints additionally require the `organizer` role. Staff users can access only sessions assigned to them.

Errors use:

```json
{
  "error": "Human-readable error message"
}
```

## Endpoints

### General

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `GET` | `/` | Public | Service message |
| `GET` | `/api/health` | Public | Database health; `503` when MongoDB is disconnected |

Example health response:

```json
{
  "status": "ok",
  "database": "connected",
  "timestamp": "2026-11-27T14:21:00.000Z"
}
```

### Authentication

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public | Sign in |
| `GET` | `/api/auth/me` | Any authenticated user | Get the current user |
| `GET` | `/api/auth/staff` | Organizer | List staff accounts |

**POST `/api/auth/login`**

Request:

```json
{
  "email": "organizer@example.com",
  "password": "password"
}
```

Success response:

```json
{
  "token": "<JWT>",
  "user": {
    "_id": "<user-id>",
    "name": "Organizer",
    "email": "organizer@example.com",
    "role": "organizer"
  }
}
```

**GET `/api/auth/me`**

Response:

```json
{
  "user": {
    "_id": "<user-id>",
    "name": "User",
    "email": "user@example.com",
    "role": "staff"
  }
}
```

**GET `/api/auth/staff`**

Response: `{ "staff": [<user>] }`

### Events

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `GET` | `/api/events` | Authenticated | List non-archived events |
| `GET` | `/api/events?includeArchived=true` | Authenticated | Include archived events |
| `GET` | `/api/events/:id` | Authenticated | Get an event and its sessions |
| `POST` | `/api/events` | Organizer | Create an event |
| `PATCH` | `/api/events/:id` | Organizer | Update an event |
| `DELETE` | `/api/events/:id` | Organizer | Delete an event and cascade related data |

Event fields:

```json
{
  "name": "Tech Conference",
  "description": "A two-day conference",
  "startDate": "2026-12-01T09:00:00.000Z",
  "endDate": "2026-12-02T18:00:00.000Z",
  "venue": "Convention Center",
  "isArchived": false
}
```

`name`, `startDate`, `endDate`, and `venue` are required when creating an event. `description` defaults to an empty string and `isArchived` defaults to `false`.

### Sessions

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `GET` | `/api/sessions` | Authenticated | List sessions; staff see only assigned sessions |
| `GET` | `/api/sessions?eventId=:eventId` | Authenticated | Filter sessions by event |
| `GET` | `/api/sessions/my` | Authenticated | Organizer gets all sessions; staff gets assigned sessions |
| `GET` | `/api/sessions/:id` | Authenticated | Get one session |
| `POST` | `/api/sessions` | Organizer | Create a session |
| `PATCH` | `/api/sessions/:id` | Organizer | Update a session |
| `POST` | `/api/sessions/:id/staff` | Organizer | Add a staff assignment |
| `DELETE` | `/api/sessions/:id/staff/:staffId` | Organizer | Remove a staff assignment |
| `DELETE` | `/api/sessions/:id` | Organizer | Delete a session and cascade related data |

Create-session request:

```json
{
  "eventId": "<event-id>",
  "title": "Opening Keynote",
  "startTime": "2026-12-01T09:00:00.000Z",
  "durationMins": 60,
  "location": "Main Hall",
  "capacity": 250,
  "assignedStaff": ["<staff-user-id>"]
}
```

To add staff, send:

```json
{
  "staffId": "<staff-user-id>"
}
```

### Registrations

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `GET` | `/api/registrations` | Authenticated | Search, filter, sort, and paginate registrations |
| `GET` | `/api/registrations/:id/logs` | Assigned staff or organizer | Get registration details and immutable timeline |
| `POST` | `/api/registrations` | Assigned staff or organizer | Create a seat hold |
| `POST` | `/api/registrations/hold` | Assigned staff or organizer | Alias for creating a seat hold |
| `POST` | `/api/registrations/:id/notes` | Assigned staff or organizer | Append an immutable note |
| `POST` | `/api/registrations/:id/confirm` | Assigned staff or organizer | Confirm a reserved registration |
| `POST` | `/api/registrations/:id/check-in` | Assigned staff or organizer | Check in a reserved or confirmed registration |
| `POST` | `/api/registrations/:id/cancel` | Assigned staff or organizer | Cancel a reserved or confirmed registration |
| `GET` | `/api/registrations/session-check/:sessionId` | Assigned staff or organizer | Check whether the current user can access a session |

Seat-hold request:

```json
{
  "sessionId": "<session-id>",
  "attendeeName": "Alex Smith",
  "attendeeEmail": "alex@example.com",
  "note": "Optional note"
}
```

A hold uses status `reserved`, reserves one active seat, and expires after `HOLDING_WINDOW_MINUTES` (default `10`). The response includes the registration and current session capacity.

Registration lifecycle:

```text
reserved -> confirmed -> checked_in
reserved -> cancelled
confirmed -> cancelled
reserved -> expired
```

Invalid transitions are rejected with `409 Conflict`.

**GET `/api/registrations` query parameters**

| Parameter | Values / format | Default |
|---|---|---|
| `q` or `search` | Search attendee name or email | None |
| `sessionId` | Session MongoDB ID | None |
| `eventId` | Event MongoDB ID | None |
| `status` | `reserved`, `confirmed`, `checked_in`, `cancelled`, `expired` | None |
| `sortBy` | `reservedAt`, `status`, `createdAt`, `session` | `reservedAt` |
| `sortOrder` | `asc`, `desc` | `desc` |
| `page` | Positive integer | `1` |
| `limit` | Integer from `1` to `100` | `20` |

Response:

```json
{
  "registrations": [],
  "total": 0,
  "page": 1,
  "limit": 20,
  "totalPages": 1
}
```

Append a note:

```json
{
  "note": "Attendee called to confirm arrival."
}
```

### Dashboard

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `GET` | `/api/dashboard/summary` | Authenticated | KPI, status, session, chart, and alert summary |
| `GET` | `/api/dashboard/alerts` | Authenticated | List capacity alerts |
| `PATCH` | `/api/dashboard/alerts/:id/dismiss` | Organizer | Dismiss an active capacity alert |

Alerts query parameter:

| Parameter | Values | Default |
|---|---|---|
| `status` | `active`, `dismissed`, `resolved`, `all` | `active` |

### CSV

| Method | Endpoint | Authorization | Description |
|---|---|---|---|
| `POST` | `/api/csv/import/:sessionId` | Organizer | Bulk-import registrations |
| `GET` | `/api/csv/export/registrations` | Authenticated | Download registration check-in CSV |
| `GET` | `/api/csv/export/logs` | Organizer | Download audit-log CSV |

Import JSON request:

```json
{
  "csvText": "attendeeName,attendeeEmail,status\nAlex Smith,alex@example.com,reserved"
}
```

Raw CSV with `Content-Type: text/csv` or `text/plain` is also accepted. CSV headers support `attendeeName` or `name`, `attendeeEmail` or `email`, and optional `status`. Valid statuses are `reserved` and `confirmed`.

Import response summary:

```json
{
  "totalRows": 3,
  "createdCount": 1,
  "importedCount": 1,
  "duplicateCount": 1,
  "invalidCount": 1,
  "failedCount": 2,
  "rows": [],
  "created": [],
  "duplicates": [],
  "errors": []
}
```

Registration export query parameters: `sessionId`, `eventId`, `status`.

Audit export query parameters: `sessionId`, `eventId`, `registrationId`.

## Authorization Matrix

| Resource/action | Organizer | Assigned staff | Unassigned staff |
|---|---|---|---|
| Login/profile/staff list | Yes | Yes | Yes |
| List events/sessions | Yes | Assigned sessions/allowed event context | Assigned sessions/allowed event context |
| Create/edit/delete events | Yes | No | No |
| Create/edit/delete sessions | Yes | No | No |
| Assign/remove staff | Yes | No | No |
| View registration timeline | Yes | Assigned session only | No |
| Hold/confirm/check in/cancel registration | Yes | Assigned session only | No |
| Import CSV | Yes | No | No |
| Export audit logs | Yes | No | No |
| Dismiss capacity alert | Yes | No | No |

## HTTP Status Codes

| Code | Meaning |
|---|---|
| `200` | Success |
| `201` | Resource created |
| `400` | Invalid request or validation failure |
| `401` | Missing, invalid, or expired authentication |
| `403` | Authenticated but not permitted |
| `404` | Resource or route not found |
| `409` | Duplicate, capacity conflict, or illegal status transition |
| `500` | Unexpected server error |
| `503` | API is running but MongoDB is disconnected |
