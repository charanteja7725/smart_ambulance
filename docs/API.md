# JSON API

Same origin as the UI. Authentication uses an HttpOnly `JSESSIONID` cookie. Before a mutation, `GET /api/auth/csrf`, then send its `token` under its returned `headerName`. Obtain a new token after login/logout. Do not replace this with localStorage credentials.

| Method / endpoint | Access | Purpose |
| --- | --- | --- |
| GET `/api/config` | Public | Safe client configuration; never secrets |
| GET `/api/auth/csrf` | Public | CSRF token and header name |
| POST `/api/auth/register` | Public + CSRF | `{name,email,password}`; always USER |
| POST `/api/auth/login` | Public + CSRF | URL-encoded `email`, `password`; creates session |
| POST `/api/auth/logout` | Session + CSRF | Invalidate session |
| GET `/api/auth/me` | Session | Own safe account fields |
| GET `/api/dashboard` | Session | Scoped requests, fleet, directory and server time |
| POST `/api/requests` | User / Admin | Create idempotent request; returns 201 |
| GET `/api/requests/{id}` | Scoped | Request and event history |
| POST `/api/requests/{id}/status` | Scoped | `{status}` with state/role validation |
| POST `/api/requests/{id}/ready` | Assigned hospital / Admin | Acknowledge readiness |
| GET `/api/requests/{id}/route` | Participants of an active trip | Traffic route or labelled estimate. Returns 409 once tracking ends. |
| POST `/api/admin/dispatch` | Admin | Retry waiting queue |
| PUT `/api/driver/location` | Driver | Own `{latitude,longitude}` |
| PUT `/api/driver/availability` | Driver | Own `{status: AVAILABLE or OFFLINE}` |
| PUT `/api/hospital/capacity` | Hospital | Own `{availableBeds,accepting}` |
| GET / POST `/api/admin/users` | Admin | List safe account fields / create staff or users |
| PUT `/api/admin/users/{id}/enabled` | Admin | `{enabled}` with active-trip protection |
| POST / PUT `/api/admin/hospitals[/{id}]` | Admin | Create / edit hospital |
| POST / PUT `/api/admin/ambulances[/{id}]` | Admin | Create / edit idle ambulance |

Example request body:

```json
{
  "clientToken": "910ac92f-2ed4-4897-a849-b9edec73c9b2",
  "patientName": "Fictional Demo Patient",
  "phone": "9999999999",
  "address": "Demo pickup, Kavali",
  "notes": "Fictional project demonstration",
  "urgency": "URGENT",
  "latitude": 14.9128,
  "longitude": 79.9927
}
```

Reuse the same `clientToken` to retry an uncertain submission; use a fresh UUID for a new request. It is scoped to the authenticated requester. User accounts may have only one active request. Expected errors include 400 invalid input, 401 missing/disabled session, 403 role or CSRF denial, 404 invisible/missing record, 409 invalid transition/resource conflict, and 429 excessive login attempts. Error responses do not expose database statements or provider credentials.

The Postman collection uses its cookie jar. Run CSRF → Login → CSRF again → Dashboard, then other requests. Local demo credentials are examples only. Change the role's email when demonstrating another role and log out first.
