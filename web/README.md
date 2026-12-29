# location app front page

Public waitlist site for the location app. This folder is separate from the Mac app and the existing local workspace.

This site is **not published**. A legal check has to clear first.

## Run locally

```bash
cd web
cp .env.example .env   # leave values empty until Supabase is configured
node server.js
```

Open http://127.0.0.1:8790

If `SUPABASE_URL` and `SUPABASE_ANON_KEY` are empty, pages still load and sign-in shows that it isn't open yet.

## Tests

```bash
node --test web/tests/front.test.js
```

## Waitlist

Sign-up goes through `POST /signup` on this server. The server checks the 16+ box, Origin, and CSRF, then calls Supabase. The browser never posts to Supabase.

After a waitlist sign-up, the page sends `POST /waitlist` to this server. Sign-in does not join the waitlist automatically. With `intent=waitlist`, sign-in shows a Join the waitlist button. The server calls `join_waitlist(p_product)` as the signed-in user. The browser never calls the RPC, and the request has no email field.

`/waitlist/confirmed` uses the server's waitlist state for the signed-in user. It does not trust `?state=` or a waitlist cookie.

State-changing POST routes require a matching Origin and CSRF token.

`BILLING_ENABLED` defaults to `0`. Billing HTML, JS, and CSS are not served while billing is off. `/api/billing/*` returns 404.
