# Architecture

GeoTeleport is a native SwiftUI Mac app plus a local full-stack web workspace, public marketing site, and download flow. It follows the shared music-migrate boundaries and keeps device commands, business rules, HTTP routes, persistence, and background work separate.

## Request flow

```text
Browser
  ├─ public pages and account forms
  └─ dashboard API → validation/services → SQLite repositories
                                      └→ durable job table
                                             ↓ atomic claim
                                         worker → Apple xcrun tools → iPhone / iPad / Simulator
```

## Shared folder ownership

- `public/`: landing page, dashboard, account flow, setup/policy pages, CSS, and browser code.
- `src/server.js`: HTTP server, static allowlist, security headers, and API dispatch.
- `src/api/`: HTTP request/response handling and local account cookie sessions.
- `src/services/`: coordinate checks, favorites, and job orchestration.
- `src/integrations/`: Apple device discovery and `simctl` / `devicectl` commands.
- `src/ai/`: reserved for explicitly requested model-backed features; GPS control currently uses deterministic rules.
- `src/db/`: SQLite connection, automatic schema setup, and repositories for accounts, favorites, sessions, and durable jobs.
- `src/storage/`: GPX export formatting and local artifacts.
- `src/jobs/`: job handler registry and worker orchestration.
- `src/db/migrations/`: versioned SQLite schema.
- `Sources/`: existing native SwiftUI app and shared domain models.

## Database and accounts

The app handles local email-and-password signup, signin, and logout. Passwords are scrypt hashes; sessions use random opaque tokens stored as hashes and held in HttpOnly, SameSite cookies. Browser writes use a double-submit CSRF token and same-origin checks. Account and workspace data stay in the private SQLite file on the Mac; no cloud keys or external auth provider are used. Password resets are performed by the local machine owner through the CLI because there is no outbound email service.

The schema creates users, sessions, `geoteleport_favorites`, and `geoteleport_jobs`. Repository queries scope data to the authenticated local user. The worker claims jobs inside an immediate SQLite transaction; transient failures retry up to three attempts and stale worker leases are reclaimable.

## Device control

The Node server and worker are intended to run on the Mac paired with the target devices. The server listens on loopback only. Jobs contain a device identifier, action, and coordinates, never account credentials. The worker rediscovers the device before executing each operation and invokes Apple tools through argument arrays without a shell.

## Design

The marketing page reuses music-migrate's landing-page hierarchy and animated three-scene hero pattern. The dashboard reuses its sidebar, step rail, top wizard, cards, system typography, responsive behavior, and light/dark tokens. GeoTeleport uses adapted location copy and a blue/teal palette.

