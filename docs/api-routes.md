# API Routes — GeoTeleport (location app)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Server, local SQLite, Supabase, Stripe, and AI configuration status |
| `GET` | `/api/auth/session` | Current user session and CSRF token |
| `POST` | `/api/auth/signup` | Create an account (Supabase Auth when configured, local SQLite fallback) |
| `POST` | `/api/auth/signin` | Sign in to an account |
| `POST` | `/api/auth/signout` | Sign out and clear session cookies |
| `GET` | `/api/billing/status` | Check signed-in user's paid subscription status from Supabase `subscriptions` |
| `POST` | `/api/billing/checkout` | Create a Stripe Checkout subscription session |
| `POST` | `/api/billing/webhook` | Receive Stripe webhooks (exempt from CSRF; verified by `stripe-signature`) and update Supabase |
| `POST` | `/api/bugs` | Submit a bug report from the dashboard modal |
| `POST` | `/api/chat` | Ask the AI Support Chatbot (`src/ai/index.js`) |
| `GET` | `/api/devices` | List USB-connected Apple iOS devices |
| `GET` | `/api/locations` | List saved favorite locations |
| `POST` | `/api/locations` | Save a favorite coordinate |
| `DELETE` | `/api/locations/:id` | Delete a saved favorite |
| `GET` | `/api/jobs` | List queued/completed location simulation jobs |
| `POST` | `/api/jobs` | Enqueue a device location job for `src/worker.js` |
| `GET` | `/api/export/gpx` | Download a GPX waypoint file |
