# Auth, billing & services

Add hybrid Supabase/SQLite authentication with CSRF protection (`src/api/auth.js`), Stripe Checkout + Webhooks (`src/integrations/payments/stripe.js`), and clean business services (`src/services/*`).

By the end of this page `src/api/routes.js` has zero direct `src/db/` imports (Architecture Rule #2) and Stripe webhooks update paid user status in Supabase.

---

### Step 1: Hybrid Auth & CSRF (`src/api/auth.js`)

When `SUPABASE_URL` + `SUPABASE_ANON_KEY` are set, `signup`, `signin`, and `currentUser` authenticate against **Supabase Auth**. When running offline without Supabase keys, they fall back seamlessly to local SQLite (`scrypt` password hashing).

### Step 2: Why `/api/billing/webhook` skips CSRF in `src/server.js`

Browser `POST` calls require the double-submit `gt_csrf` cookie + `X-CSRF-Token` header. Stripe's webhook server doesn't have your browser cookie — so `src/server.js` exempts `/api/billing/webhook` from `requireCsrf(req)` and instead verifies Stripe's HMAC-SHA256 `stripe-signature` inside `src/services/billing.js`!

### Step 3: Services (`src/services/*`)

- `locations.js` — `list`, `save`, `remove` favorite coordinates.
- `location-jobs.js` — `enqueue`, `list` background device location jobs.
- `billing.js` — `getBillingStatus`, `createCheckout`, `handleWebhook`.
- `support.js` — `submitBug`, `askSupport` (delegates to `src/ai/index.js`).

---

## Check

```bash
cd "/Users/hao/Desktop/all my projects/location app"
npm test
```

You should see `✔ src/api/routes.js does not import src/db directly (Architecture Rule #2)` and `✔ stripe checkout returns unconfigured cleanly when env vars are missing`.

---

**Previous:** [← Database](03-database.md) · **Next:** [Device worker, GPX & Swift Mac app →](05-worker-and-mac-app.md)
