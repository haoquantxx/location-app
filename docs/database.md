# Database Setup — GeoTeleport (Location App)

This guide walks through setting up **Supabase (PostgreSQL)** for **GeoTeleport**. GeoTeleport works locally offline via SQLite (`src/db/client.js`) out of the box, and connects seamlessly to **Supabase** for cloud accounts, paid-user subscriptions, favorites sync, and bug reports.

---

## 1. Why We Need a Database

- **Know who is a paid user** (`public.subscriptions` synced from Stripe webhooks) so both the web dashboard and the native Mac app (`GeoTeleport.app`) know whether Pro features are unlocked.
- **Sync user accounts & saved GPS favorites** (`public.profiles`, `public.favorites`).
- **Track queued device location jobs** (`public.location_jobs`) executed by `src/worker.js`.
- **Log dashboard bug reports** (`public.bug_reports`).

---

## 2. Create Your Supabase Project

1. Go to [supabase.com](https://supabase.com) and click **New Project**.
2. Name the project `geoteleport`.
3. Set a strong database password and choose your region.

---

## 3. Apply the Schema (`supabase/schema.sql`)

1. Open **SQL Editor** in Supabase.
2. Paste [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**.

### Core Tables Created
| Table | Purpose | Access Rule (RLS) |
|---|---|---|
| `public.profiles` | User profile metadata linked to `auth.users` | Scoped to `auth.uid() = id` |
| `public.subscriptions` | Stripe customer/subscription IDs and paid status | Users can `SELECT` own row; server writes via `POST /api/billing/webhook` |
| `public.favorites` | Saved GPS coordinates (`name`, `latitude`, `longitude`) | Scoped to `auth.uid() = user_id` |
| `public.location_jobs` | Queued iOS device location jobs processed by `src/worker.js` | Scoped to `auth.uid() = user_id` |
| `public.bug_reports` | Bug reports submitted via `POST /api/bugs` | Scoped to `auth.uid() = user_id` |

---

## 4. Security & Network Restrictions

1. **Row-Level Security (RLS):** Enabled and forced on all five tables.
2. **Webhook Protection:** `POST /api/billing/webhook` is exempt from browser CSRF cookies and verified strictly via Stripe's HMAC `stripe-signature` header.
3. **Network Restrictions:** In Supabase **Settings → Database → Network Restrictions**, allow only your Mac IP and production server IP for direct Postgres access.

---

## 5. Connect Your Local App (`.env`)

`location app/.env` is linked to your shared master `/Users/hao/Desktop/.env`:

```bash
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-publishable-or-anon-key
SUPABASE_SECRET_KEY=your-secret-or-service-role-key

STRIPE_SECRET_KEY=sk_live_or_test_...
STRIPE_PRICE_ID=price_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

---

## 6. Verify Everything Works

```bash
cd "/Users/hao/Desktop/all my projects/location app"
npm test
npm run dev      # Web companion + API (src/server.js)
npm run worker   # Device location worker (src/worker.js)
```
