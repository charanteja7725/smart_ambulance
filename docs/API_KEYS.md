# External services and keys

## Required for the first demo: none

- The demo database is local H2.
- Browser GPS uses the browser's permission prompt. It does not need an API key.
- Leaflet displays OpenStreetMap standard tiles with visible attribution. These are a best-effort community service, not a production emergency-service SLA. Follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- In-app notifications and five-second polling use your own Spring Boot server.
- No OpenAI, Gemini, SMS, email or paid LLM service is required. An LLM is not a substitute for routing or an evaluated ETA model.

## Optional: TomTom traffic routes

The owner must create the account and key. This repository cannot issue credentials on another person's provider account.

1. Open [MyTomTom](https://my.tomtom.com/) and create/sign in to your account. Complete email verification if prompted.
2. Open **API & SDK Keys**. Select/create the key for a project with **Routing API** access. Some accounts have a default key named **My first API key**.
3. Review the provider's current plan, limits and usage controls. Do not assume unrestricted free usage.
4. Store the key as the **server-only** environment variable `TOMTOM_API_KEY`.
5. Restart the app. Open an assigned request and choose **View route**. A successful route is labelled **Traffic route © TomTom**. A rejected key, network failure, unsupported route or quota failure remains visibly **Distance estimate**.
6. Restrict and rotate the key according to TomTom's current key-management options. Never paste it into JavaScript, commit it, put it in a screenshot, or share it publicly.

PowerShell for a local demo session:

```powershell
$env:TOMTOM_API_KEY="YOUR_PRIVATE_KEY"
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=demo"
```

With Docker Compose, set `TOMTOM_API_KEY` in the ignored `.env` file and restart the app container. With a hosting provider, use its secret/environment settings.

The adapter uses TomTom Maps Routing API v1 `calculateRoute`, `routeType=fastest`, `traffic=true`, `departAt=now`, `travelMode=car`. The output is a normal car route; it does not model emergency vehicle exemptions. Review future Orbis migration separately rather than changing API shapes without tests.

Official references checked during implementation:

- [How to get an API key](https://docs.tomtom.com/platform/documentation/my-tomtom/how-to-get-a-tomtom-api-key)
- [Calculate Route API](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route)
- [API key best practices](https://docs.tomtom.com/platform/documentation/api-best-practices/api-key-management-best-practices)

## MySQL credentials

MySQL requires a database URL, username and password, not an external API key. Use your own local database or hosting provider account. No real provider account, subscription or charge is created by this project.

## Later integrations

SMS, email and push notifications are not implemented in v0.1, so no credentials for those services are requested yet. Select the provider and implement delivery/retry/audit behavior before collecting keys.
