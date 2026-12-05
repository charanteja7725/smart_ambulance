# Report analysis and implementation coverage

Source: the supplied four-page `AI_Enabled_Smart_Ambulance_Project_Report_Styled.pdf`. Pages 2–4 specify the application and stack. It is a high-level proposal, not a detailed specification: it does not provide a trained model, dataset, API credentials, real hospital directory, routing provider or exact workflow.

| Requirement in report | Implementation in v0.1 | Limit / next step |
| --- | --- | --- |
| Admin module | Dashboard; people, fleet and hospital management; dispatch retry; request transitions/history | Records are disabled/paused rather than erased |
| User module | Public user-only registration, ambulance request, scoped tracking, cancellation before care starts | No phone OTP or password recovery yet |
| Ambulance Driver module | Own assignments, acceptance, GPS consent/start/stop, progress and availability | Browser must remain open; GPS needs HTTPS or localhost |
| Hospital module | Own incoming cases, patient details, readiness and bed/admission updates | No hospital information-system integration |
| Nearest available ambulance | Nearest three eligible vehicles compared by ETA; fresh GPS and 40 km limit | Geographic prefilter; no guarantee of global optimality |
| AI-based route selection | Explainable heuristic baseline and optional TomTom traffic route adapter | No trained project-specific ML model; no invented accuracy |
| Traffic-aware fastest route | TomTom fastest car route with traffic and departure now | Needs key, live validation and region/provider coverage; normal car constraints, not emergency-vehicle privileges |
| GPS tracking | Explicit browser geolocation, persisted updates, scoped map markers | Five-second dashboard polling; not background tracking |
| Patient information before arrival | Receiving hospital sees caller details after assignment | No medical diagnosis or automated clinical triage |
| Secure role access | BCrypt, session fixation protection, CSRF, validation, scoped reads and writes, login throttling | Single-process sessions/rate limits; deployment hardening still needed |
| Layered architecture | Controllers → services → repositories → entities | Small project optimized for a single application instance |
| HTML/CSS/JS/Bootstrap | Static frontend with pinned locally served libraries | No React/framework substitution |
| Spring Boot / Maven | Java 21 and Maven Wrapper | Use a full JDK to compile |
| MySQL | MySQL profile, Flyway migration, Docker setup and CI job | H2 is only the explicitly selected demo/test convenience |
| Windows 10/11, STS/Eclipse, Postman | Wrapper commands, Maven project import, Postman collection | No proprietary IDE required |

## Explicit design assumptions

- Default map/demo area is Kavali; facilities and people are fictional.
- Callers self-report ROUTINE, URGENT or CRITICAL. The software does not infer severity.
- Each user has at most one active request. Admin can enter multiple requests.
- Hospital capacity means **unreserved beds**. Dispatch subtracts one; cancellation restores it; completed handover leaves it occupied. Staff manually add capacity when beds become available.
- Ambulance equipment is recorded but not used to make clinical suitability decisions.
- Driver progress follows a strict state machine. Users cannot cancel after the crew reaches the scene.
- The queue is checked on request creation, new vehicle availability, fresh GPS from an available vehicle, hospital capacity changes and the release of an assigned vehicle. A dispatcher can also retry it manually.
- Requests are not silently marked dispatched when resources or recent GPS are unavailable.
