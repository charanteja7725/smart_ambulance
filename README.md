# Smart Ambulance

A working first version of **AI-Enabled Smart Ambulance Management and Emergency Healthcare System Using GPS**, based on the supplied PBR VITS final-year project report (2026–2027).

**Academic prototype:** requests in this application do not contact real emergency services. Use fictional patient data. The current intelligent dispatch is an explainable heuristic, not a trained AI model or clinical triage system.

## Stack from the report

- Frontend: HTML, CSS, JavaScript, Bootstrap 5.3.8; Leaflet maps.
- Backend: Java **21 JDK**, Spring Boot 3.5.16, Spring Security, Spring Data JPA.
- Database: **MySQL 8.4** with Flyway migrations. An explicit **H2 demo profile** is included for a quick local demonstration.
- Build: Maven Wrapper 3.9.11. Node is needed only to update vendored frontend libraries or run browser tests, not to run the application.

## Start on Windows — no API key or MySQL needed

1. Install a **Java 21 JDK** (a JRE alone is insufficient), and make sure `java -version` and `javac -version` both show 21.
2. Clone this repository and open PowerShell in its folder:

   ```powershell
   git clone https://github.com/charanteja7725/smart_ambulance.git
   cd smart_ambulance
   .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=demo"
   ```

3. Open **http://localhost:8080**. Choose a demo role on the sign-in screen.

macOS/Linux:

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=demo
```

The first build downloads Maven and Java dependencies. Internet is also needed for background map tiles. The application still handles requests if tiles are unavailable.

### Hosted presentation

Open the [Smart Ambulance demo](https://smart-ambulance-3ruu.onrender.com) and select **Dispatch admin**, **User**, **Driver** or **Hospital**. Each new browser starts with its own fictional Kavali trip, three ambulances and three hospitals. Sign out and choose another role to follow the same trip. To present on two devices, select **Share demo** and open the copied link in a second browser. Anyone with that link can explore and change that demo’s records.

The Render web service uses `SPRING_PROFILES_ACTIVE=hosted-demo` and `SESSION_COOKIE_SECURE=true`. The sample data lives in memory and resets when the service restarts or the workspace has been idle for 30 minutes. Use fictional details. The `mysql` profile is available for persistent deployments. For traffic routing, set the full server-side `TOMTOM_API_KEY` in Render’s Environment settings. An incomplete key or an unavailable provider leaves the route labelled **Distance estimate**.

### Demo accounts

All use **`DemoPass123!`** in the local and hosted demo profiles. MySQL deployments create their own administrator.

| Role | Email | Purpose |
| --- | --- | --- |
| Admin | `admin@demo.local` | Manage requests, people, fleet and hospitals |
| User | `user@demo.local` | Track the seeded fictional request |
| Driver | `driver@demo.local` | Respond to the seeded assignment |
| Hospital | `hospital@demo.local` | Receive and acknowledge the seeded patient |
| Additional driver | `driver2@demo.local` | Available second ambulance |
| Additional driver | `driver3@demo.local` | Offline third ambulance |

The seeded Kavali facilities, names and request are fictional. Use separate browser profiles/incognito windows to demonstrate several roles together. Tabs in the same browser profile share the same login cookie.

Local demo data survives restarts in `data/`. To reset a disposable local demo, stop the app and delete that directory. Demo GPS freshness is extended to seven days so the seed can be demonstrated. MySQL uses 15 minutes.

## What works

- User registration, password hashing, session login/logout, CSRF protection and authorization on the server.
- User request submission, caller-reported urgency, pickup coordinates, notes and idempotency.
- Dispatch ranks waiting cases by reported urgency and arrival time. When a vehicle becomes available or a hospital reopens beds, dispatch checks the queue automatically.
- Atomic ambulance assignment and bed reservation; simultaneous requests cannot claim the same vehicle.
- Driver acceptance, response, pickup, hospital transfer and handover. Invalid transitions are rejected.
- Explicit browser GPS sharing, start/stop controls, and driver availability.
- Hospital incoming-patient list, readiness acknowledgement, unreserved bed count and admission status.
- Admin account creation/deactivation, ambulance creation/editing, hospital creation/editing, request history and queue retry.
- Role-scoped dashboards, five-second polling while the page is visible, and response timelines.
- Maps and an optional server-side TomTom traffic routing adapter, with an explicitly labelled distance-only fallback.
- Responsive desktop/mobile UI, API tests, browser tests, Docker/MySQL setup and GitHub Actions.

## MySQL with Docker

1. Install Docker Desktop and copy `.env.example` to `.env`.
2. Set unique `DB_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` (at least 12 characters).
3. Run:

   ```bash
   docker compose up --build
   ```

4. Open http://localhost:8080 and sign in with your bootstrap administrator account. Add hospitals, staff and ambulances. Public registration creates **User** accounts only.

MySQL stores data in the `mysql-data` Docker volume. Docker publishes the app on localhost only. Do not publish the demo profile. Use HTTPS and `SESSION_COOKIE_SECURE=true` for a hosted deployment; a hosted database also needs its provider's TLS connection settings.

For a locally installed MySQL server, create the database and application user yourself. Set the variables in `.env.example` as **OS environment variables**, then run `./mvnw spring-boot:run -Dspring-boot.run.profiles=mysql`. Spring Boot does **not** automatically read `.env` when launched with Maven; Docker Compose does. See [setup instructions](docs/SETUP.md).

## API keys

**No paid API or LLM key is needed for the first demonstration.** Browser GPS has no API key; map tiles use OpenStreetMap with attribution and usage-policy requirements. MySQL uses database credentials, not an API key.

For road routes informed by traffic, create your own TomTom account, obtain a Routing API key in **MyTomTom → API & SDK Keys**, and set the server environment variable `TOMTOM_API_KEY`. The key is never sent to the frontend or committed to Git. [Step-by-step guide](docs/API_KEYS.md).

Without a valid key/provider response, ETAs use a distance heuristic and routes are dashed straight-line estimates. They are **not driving directions**. A configured key has not been validated until a real provider request succeeds.

## Tests

```bash
./mvnw verify
npm ci
npx playwright install chromium
npm run test:ui
```

The browser suite starts the built JAR with an isolated in-memory demo database. `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can select an already installed Chromium. A manually running server at port 8080 may be reused locally; stop it to use an isolated test database.

The Java workflow suite can also target MySQL by setting `TEST_DB_URL`, `TEST_DB_USERNAME`, and `TEST_DB_PASSWORD` before `./mvnw test`. **Use a disposable test database:** the suite clears application tables before each test. CI runs H2, MySQL and browser checks separately.

## Project documentation

- [Requirements and implementation status](docs/REQUIREMENTS.md)
- [Architecture, authorization and dispatch](docs/ARCHITECTURE.md)
- [Setup and demonstration walkthrough](docs/SETUP.md)
- [External API keys](docs/API_KEYS.md)
- [API reference](docs/API.md)
- [Postman collection](docs/Smart_Ambulance.postman_collection.json)
- [Remaining work](docs/ROADMAP.md)

The report calls for AI-assisted dispatch and traffic-aware routing. This version provides the dispatch baseline and an optional traffic provider. A project-specific ETA model and evaluation on measured trips are planned research work.
