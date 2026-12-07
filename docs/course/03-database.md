# Database

Set up GeoTeleport's dual database layer: **local SQLite** (`src/db/client.js`) for instant offline Mac operation and **Supabase Postgres** (`supabase/schema.sql` + `src/db/supabase-store.js`) for cloud accounts, paid Pro subscriptions, favorites sync, and bug reports.

By the end of this page both local SQLite and Supabase RLS schemas are ready and tested.

---

### Step 1: Local SQLite (`src/db/client.js` & `repositories/`)

- `src/db/client.js` opens `data/geoteleport.sqlite` in WAL mode and runs `migrations/20261206100000_geoteleport_core.sql` automatically.
- `src/db/repositories/users.js`, `favorites.js`, and `jobs.js` encapsulate all SQL queries cleanly so no other file writes raw SQL.

### Step 2: Supabase Cloud Database (`supabase/schema.sql` & `src/db/supabase-store.js`)

Paste [`supabase/schema.sql`](../../supabase/schema.sql) into Supabase SQL Editor and click **Run**. It creates:
- `public.profiles`, `public.subscriptions`, `public.favorites`, `public.location_jobs`, `public.bug_reports` — all with `ENABLE` and `FORCE ROW LEVEL SECURITY`.

`src/db/supabase-store.js` exposes `authSignup`, `authSignin`, `authGetUser`, `addBugReport`, `getSubscription`, and `saveSubscription`, handling `sb_secret_...` keys safely without placing them in `Authorization: Bearer`.

---

## Check

```bash
cd "/Users/hao/Desktop/all my projects/location app"
npm test
```

You should see:
- `✔ supabase/schema.sql enables and forces row-level security on user tables`
- `✔ supabase-store falls back cleanly when unconfigured`

---

**Previous:** [← Project setup](02-project-setup.md) · **Next:** [Auth, billing & services →](04-auth-and-billing.md)
