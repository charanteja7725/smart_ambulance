# Setup and demonstration

## STS / Eclipse

Install a Java 21 JDK. In STS/Eclipse choose **Import → Maven → Existing Maven Projects**, select this repository, and use the JDK 21 execution environment. Run `SmartAmbulanceApplication` with program argument `--spring.profiles.active=demo` for the demonstration.

## Local MySQL without Docker

Create a database and a dedicated application user with privileges on that database only. Set environment variables before running Maven. Example PowerShell values:

```powershell
$env:SPRING_PROFILES_ACTIVE="mysql"
$env:DB_URL="jdbc:mysql://localhost:3306/smart_ambulance?serverTimezone=UTC"
$env:DB_USERNAME="ambulance"
$env:DB_PASSWORD="YOUR_DATABASE_PASSWORD"
$env:BOOTSTRAP_ADMIN_EMAIL="your-admin@example.com"
$env:BOOTSTRAP_ADMIN_PASSWORD="YOUR_LONG_UNIQUE_PASSWORD"
.\mvnw.cmd spring-boot:run
```

Flyway creates application tables. The bootstrap administrator is created only when `app_user` is empty. Changing bootstrap variables later does not overwrite an existing administrator password. Use a separate database for tests.

## Suggested viva demonstration

1. Start the demo profile. Show the login screen and explain the four roles.
2. Open admin in one browser profile, driver in another and hospital in a third.
3. Admin sees fictional AMB-101 assigned, AMB-102 available and AMB-103 offline.
4. Open the seeded request as the driver and accept it. Start GPS sharing only on a device where you want to share location; a local computer outside Kavali will move that vehicle's marker to your actual coordinates.
5. Move through Start response → Arrived at pickup → Start hospital transfer.
6. Hospital opens the same incoming request and marks the team ready. Show the event history and five-second updates.
7. Complete handover. The ambulance becomes available; the bed remains occupied.
8. Register a new user and submit a request with fictional Kavali coordinates. Demonstrate automatic assignment or an explicit waiting state.
9. Take all available vehicles offline or pause admissions at every nearby hospital. Submit a request as a user with no active case. Restore a vehicle and a bed, then watch the waiting case receive an assignment automatically. The admin can also select **Retry waiting queue**.
10. Explain the current dispatch baseline honestly. Without TomTom, the dashed map segment is an estimate, not a road route or trained AI output.

## Mobile GPS

A smartphone can use the responsive UI. Browser GPS generally requires **HTTPS**; HTTP on a laptop's LAN IP is not a secure context. Localhost is a development exception on the same device. For phone testing, use an authorized HTTPS development tunnel or deploy with HTTPS and secure cookies. This repository does not publish or expose the app automatically.

## Troubleshooting

- `JAVA_HOME` / release errors: install a full Java 21 JDK and make sure Maven uses it. `./mvnw -version` shows the runtime.
- Port 8080 occupied: stop the existing app, or set `PORT=8081` and open that port.
- No map background: check the browser's internet access to `tile.openstreetmap.org`. The app's forms/tables still work.
- No ambulance assigned: check vehicle availability, enabled driver, recent location, 40 km radius, accepting hospital and unreserved beds.
- Hospital not accepting: new dispatches wait; existing incoming cases remain assigned.
- Driver cannot go available: share a recent GPS position first, or have admin correct the initial coordinates for a controlled demo.
- 403 after session changes: refresh the page to get a new CSRF token.
- Login does not use the expected role: tabs share cookies. Use separate profiles or incognito sessions.
- `.env` edits ignored with Maven: export OS environment variables. `.env` is loaded by Compose, not automatically by Spring Boot.
- Existing demo request: finish or cancel it before creating another as the same user. New user accounts have no seeded request.
