# Architecture and decisions

A single Spring Boot service serves the static browser UI and same-origin JSON API. This keeps session cookies and CSRF straightforward and avoids an unnecessary frontend server.

```mermaid
flowchart TD
  UI["Browser: four role workspaces"] --> C["Controllers: validation and authorization"]
  C --> S["Services: workflow and dispatch"]
  S --> R["JPA repositories"]
  R --> DB[("MySQL")]
  S --> T["TomTom routing adapter"]
  T --> F["Explicit distance fallback"]
```

## Data model

`app_user` stores identity, BCrypt password hash, role, enabled status and optional hospital affiliation. `ambulance` has one unique driver, GPS position/time, equipment label and availability. `hospital` records location, admission state and unreserved beds. `emergency_request` holds the caller's submission, resource assignments, the original assigned driver, status and dispatch explanation. Driver identity is preserved on each request so changing a vehicle's driver does not expose historical patients to the replacement. `request_event` records server-generated workflow events. `dispatch_mutex` serializes resource changes across application connections.

IDs are server generated. `(requester_id, client_token)` is unique. Clients cannot write ownership, assignment, timestamps or privileged roles through public registration.

## Trip lifecycle

```mermaid
stateDiagram-v2
  direction TB
  [*] --> REQUESTED
  REQUESTED --> ASSIGNED: resources available
  ASSIGNED --> ACCEPTED: driver accepts
  ACCEPTED --> EN_ROUTE: starts response
  EN_ROUTE --> AT_SCENE: reaches pickup
  AT_SCENE --> TRANSPORTING: starts transfer
  TRANSPORTING --> COMPLETED: handover confirmed
  REQUESTED --> CANCELLED
  ASSIGNED --> CANCELLED
  ACCEPTED --> CANCELLED
  EN_ROUTE --> CANCELLED
  AT_SCENE --> CANCELLED: admin only
  COMPLETED --> [*]
  CANCELLED --> [*]
```

Cancelling a transporting case is rejected. Admin and assigned driver can advance trips; the receiving hospital can acknowledge readiness. Readiness is independent of trip state and does not pretend the patient has arrived.

## Authorization

| Actor | Requests visible | Resource changes |
| --- | --- | --- |
| User | Own only | Create and cancel own eligible requests |
| Driver | Assigned ambulance's requests | Own GPS, availability, assigned trip progress |
| Hospital | Assigned receiving hospital's cases | Own capacity and incoming readiness |
| Admin | All | Manage people, fleet, hospitals, dispatch and progress |

Unrelated request lookups return 404, including route and timeline endpoints. Users and hospitals can track an assigned vehicle during an active trip. When a trip closes, its timeline remains available to its participants and its live route becomes unavailable. Dashboards query request history by the signed-in account's role. The facility directory is visible to authenticated accounts. The server checks account status on every authenticated API operation.

## Dispatch algorithm

1. Acquire the database dispatch mutex inside the transaction.
2. Sort waiting requests by CRITICAL → URGENT → ROUTINE, then creation time.
3. Find an accepting hospital within 40 km with an unreserved bed, minimizing straight-line pickup-to-hospital distance.
4. Find AVAILABLE ambulances with enabled drivers and sufficiently recent coordinates within 40 km; shortlist the nearest three.
5. If configured, obtain each shortlist vehicle's traffic-aware route. If **any** lookup falls back, compare all candidates using the same distance-estimate method.
6. Select the lowest travel time in seconds. Break ties by distance and then vehicle ID. Reserve the ambulance and bed and append an event atomically. Round the ETA to minutes for display.
7. If no eligible resources exist, retain REQUESTED and record the waiting reason. A change that can free a bed or vehicle triggers another allocation attempt. Automatic assignment events identify the dispatch system as the actor.

Fallback ETA: `ceil(Haversine_km × 1.3 / 30 × 60)`, minimum one minute. It assumes a simple detour multiplier and 30 km/h. These are demonstration assumptions, not learned parameters. The displayed fallback distance is straight-line distance. Initial ETA is timestamped at dispatch; route previews have their own calculation time.

The route provider uses bounded connection/read timeouts, a short in-memory cache and no secret-bearing exception logs. The mutex is intentionally coarse for a small academic project; network requests inside it limit throughput. A production design should compute candidates outside locks, then atomically revalidate/claim resources with bounded retries and a worker queue.

## Security and operational boundaries

Session cookies are HttpOnly and SameSite=Lax; secure cookies are configurable for HTTPS. CSRF tokens are fetched before login and refreshed afterward. Frontend text is escaped, CSP blocks arbitrary scripts, and the public registration DTO cannot include roles. Password hashes never appear in API responses. Logs do not intentionally record submitted patient fields or routing credentials.

All library assets are local. OSM tiles require network access, attribution and policy-compliant use. There is no caching or prefetch of tiles beyond normal browser behavior. Provider/OSM traffic is separate from patient details: routing sends coordinates, not names, contacts or notes.

This is not a production healthcare platform: no medical suitability engine, consent/retention policy, encrypted database configuration, durable notification queue, failover, audit export, backup operations or emergency-service agreements are implemented. These require project-specific design and review before real use.
