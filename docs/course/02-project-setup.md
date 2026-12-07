# Project setup

Set up the `location app` directory, link your shared `.env`, build the four `src/lib/` utilities (`config.js`, `logger.js`, `http.js`, `validation.js`), and start the server.

By the end of this page your Node.js server answers on `GET /api/health` and validates GPS coordinates.

---

### Link secrets & check scripts

```bash
cd "/Users/hao/Desktop/all my projects/location app"
ln -sf ../.env .env
```

`package.json` includes `dev`, `start`, `worker`, `reset-password`, and `test` on Node 22.13+ (needed for built-in `node:sqlite`).

### Pause `server.js` to build `src/lib/`

Before writing routes, build the four low-level helpers every file imports:
- `src/lib/config.js` — `loadEnv()` + `host`, `port`, `appBaseUrl`, `dataDir`.
- `src/lib/logger.js` — `write(level, message, details)` JSON logger.
- `src/lib/http.js` — `sendJson`, `sendError`, `readBody`, `parseCookies`, `safeEqual`, `setCookie`.
- `src/lib/validation.js` — `coordinate({ latitude, longitude })` (rejects invalid GPS bounds with HTTP 400) and `text(value, label, max)`.

---

## Check

Run the validation & GPX tests:

```bash
cd "/Users/hao/Desktop/all my projects/location app"
npm test
```

You should see `✔ coordinate validates latitude and longitude bounds` and `✔ text trims and enforces max length`.

---

**Previous:** [← Introduction](01-introduction.md) · **Next:** [Database →](03-database.md)
