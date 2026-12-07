# Website, dashboard & tests

Connect the marketing landing page, login page, and interactive map dashboard (with Stripe Upgrade Pro, Bug Report Modal, and Floating AI Support Chat), then verify everything with `npm test`.

By the end of this page all 10 automated tests pass and visitors can download `GeoTeleport.app` directly from the site.

---

### Frontend pages (`public/`)

- `public/index.html` + `css/landing.css` + `js/landing.js` — Marketing landing page with Mac app download link (`/downloads/GeoTeleport-macOS-arm64.zip`) matching `music-migrate`'s design tokens.
- `public/auth.html` + `css/auth.css` + `js/auth-ui.js` — Account signup/signin.
- `public/dashboard.html` + `css/app.css` + `js/dashboard.js` — Interactive world map, connected device picker, GPX export, saved favorites, job activity log, plus `initGeoPortfolioWidgets()` for **Plan status**, **Upgrade Pro** (`/api/billing/checkout`), **Report Bug** modal (`/api/bugs`), and **Floating Support Chat** (`/api/chat`) — automatically sending `X-CSRF-Token` from the `gt_csrf` cookie!

---

## Check

Run all automated tests:

```bash
cd "/Users/hao/Desktop/all my projects/location app"
npm test
```

Expected result: **10/10 tests passing**.

Run both processes locally and open `http://127.0.0.1:8787`:

```bash
npm run dev      # Terminal 1: Web server
npm run worker   # Terminal 2: Device location worker
```

---

**Previous:** [← Device worker, GPX & Swift Mac app](05-worker-and-mac-app.md) · **Back to:** [Course Index](README.md)
