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

After sign-up or sign-in, the page sends `POST /waitlist` to this server. The server calls `join_waitlist(p_product)` as the signed-in user. The browser never calls the RPC, and the request has no email field.

`BILLING_ENABLED` defaults to `0`, which hides billing UI. `/privacy` and `/terms` exist but are not linked from the live pages yet.
