# GeoTeleport — Full-Stack Course Guide

Build **GeoTeleport** from an empty folder: a native SwiftUI Mac app for USB iOS GPS simulation paired with a marketing website, Supabase + SQLite hybrid database, Stripe billing, background device worker, and AI support chat.

---

## Course Sidebar

### Getting started
1. [Introduction](01-introduction.md) — How the Mac app, web portal, and background worker fit together
2. [Project setup](02-project-setup.md) — Folder layout, `.env`, `src/lib/*`, and first `/api/health` check

### Database, Auth & Billing
3. [Database](03-database.md) — Offline SQLite + Cloud Supabase (`supabase/schema.sql`, RLS, `supabase-store.js`)
4. [Auth, billing & services](04-auth-and-billing.md) — Hybrid Supabase/SQLite Auth, CSRF, Stripe Webhooks, and `src/services/*`

### Device Worker, AI & Mac App
5. [Device worker, GPX & Swift Mac app](05-worker-and-mac-app.md) — `apple-devices.js`, `gpx.js`, `src/worker.js`, `src/ai/index.js`, and `Sources/`

### Website & Verification
6. [Website, dashboard & tests](06-website-and-tests.md) — Marketing site, map dashboard, Upgrade Pro, Bug Modal, Floating Chat, and `npm test`

### Evals & Deployment
7. [Evals & automated tests](07-evals.md) — Running `npm test` (10 checks) before every deploy
8. [Server setup](08-server-setup.md) — SSH keys, VPS firewall, non-root user, and Supabase network restrictions
9. [Deploy with Docker](09-deploy-with-docker.md) — One image, two Docker Compose services (`api` + `worker`)
