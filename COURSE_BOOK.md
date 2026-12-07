# GeoTeleport

Build a local-first iOS GPS location-testing studio with a native SwiftUI Mac app, a zero-dependency Node.js companion server, dual SQLite + Supabase Postgres persistence, a background Apple device worker, Stripe subscriptions, and an AI support assistant — then package the web stack with Docker Compose.

In this guide you build **GeoTeleport** from an empty folder to a complete system. Developers testing location-based iOS apps pick a coordinate on a world map, export a `.gpx` file, or queue a simulated GPS jump onto a USB-connected iPhone, iPad, or iOS Simulator.

## The product

Simulating GPS coordinates on real iOS 17+ devices requires Xcode's `devicectl` and `simctl` command-line tools, Developer Mode on the phone, and careful validation so malformed coordinates never reach the device. GeoTeleport combines two interfaces around one clean architecture:

| Part | Runs on | Job |
|---|---|---|
| `GeoTeleport.app` (`Sources/`) | Customer's Mac | Native SwiftUI map search, Apple StoreKit 2, Keychain quota ledger, and direct `xcrun` control |
| Web portal & worker (`src/` + `public/`) | Local Mac (`127.0.0.1:8787`) or VPS | Marketing & download site, Supabase/SQLite accounts, Stripe Pro billing, durable device job queue, GPX export, bug modal, and AI support chat |

## How it works

1. The HTTP server (`src/server.js`) binds strictly to loopback (`127.0.0.1`), enforces CSRF cookies on browser `POST` requests, and routes `/api/*` through `src/api/routes.js`.
2. `src/api/routes.js` contains zero database SQL — it calls `src/services/*`, which validates inputs with plain code (`src/lib/validation.js`) before touching any database or device tool.
3. Device actions (`set_location`, `clear_location`) are saved as `queued` rows in SQLite (`geoteleport_jobs`). A separate process (`src/worker.js`) claims one job at a time inside an immediate transaction, runs `xcrun devicectl` or `xcrun simctl`, and retries failed leases automatically.
4. Cloud accounts, paid Pro status (`public.subscriptions`), and bug reports sync to Supabase Postgres under Row-Level Security (`supabase/schema.sql`), while local SQLite keeps offline Mac device testing working with zero cloud setup.

## What you will build

- Four low-level `src/lib/` modules (`config.js`, `logger.js`, `http.js`, `validation.js`) and GPX XML export (`src/storage/gpx.js`).
- A transactional SQLite queue (`src/db/client.js`, `repositories/*`) plus a cloud Supabase RLS store (`supabase/schema.sql`, `src/db/supabase-store.js`).
- An Apple device integration (`src/integrations/apple-devices.js`) and durable retry worker (`src/worker.js`).
- Hybrid Supabase + offline `scrypt` authentication with CSRF double-submit cookies (`src/api/auth.js`) and a terminal password-reset CLI (`src/cli/reset-password.js`).
- Stripe Checkout + HMAC webhook billing (`src/integrations/payments/stripe.js`, `src/services/billing.js`) and OpenAI/Anthropic/Gemini support chat (`src/ai/index.js`, `src/services/support.js`).
- Automated tests (`tests/geoteleport.test.js`), Docker Compose (`Dockerfile`, `docker-compose.yml`), the web dashboard (`public/`), and the native Swift Mac app (`Sources/`).

## What you need

- A Mac with Xcode (for physical iOS device & Simulator tools) and Node 22.13 or later (for built-in `node:sqlite`).
- A Supabase account and Stripe account (optional for local-only mode; required for cloud accounts and paid Pro billing).

## How to use this guide

- Every step names a file and gives its complete code.
- **Replace** means overwrite the whole file with the new version.
- Underneath every file, **What each function does** explains both its purpose and how its code works step by step.
- Every section ends with a **Check**. Run it before moving on.

---

## 1. Project setup & core guards

Create the project folders, `package.json`, `.env`, the four `src/lib/` helpers, and GPX XML generation (`src/storage/gpx.js`).

By the end of this section you have coordinate validation, safe JSON/cookie utilities, structured logging, and verified `.gpx` XML output.

### Create the folders & `package.json`

```bash
mkdir -p "location app"/{public/{css,js,downloads},src/{api,cli,services,integrations/payments,ai,db/{migrations,repositories},storage,jobs/handlers,lib},supabase,tests,docs/screenshots,temp}
cd "location app"
ln -sf /Users/hao/Desktop/.env .env
```

`package.json`
```json
{
  "name": "geoteleport",
  "version": "1.1.0",
  "private": true,
  "description": "GeoTeleport native Mac app, local account portal, and device-control web companion",
  "scripts": {
    "dev": "node --watch src/server.js",
    "start": "node src/server.js",
    "worker": "node src/worker.js",
    "reset-password": "node src/cli/reset-password.js",
    "test": "node --test"
  },
  "engines": { "node": ">=22.13" }
}
```

### Write `src/lib/config.js` and `src/lib/logger.js`

`src/lib/config.js`
```javascript
const fs = require('node:fs');
const path = require('node:path');

function loadEnv(file = path.resolve(process.cwd(), '.env')) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
loadEnv();
const host = process.env.HOST || '127.0.0.1';
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  throw new Error('HOST must be loopback. Device-control requests are designed for the local Mac.');
}
const port = Number(process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}
module.exports = Object.freeze({
  host,
  port,
  appBaseUrl: (process.env.APP_BASE_URL || `http://${host}:${port}`).replace(/\/+$/, ''),
  dataDir: path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data')),
  databaseReady: true,
});
```

`src/lib/logger.js`
```javascript
function write(level, message, details = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...details });
  (level === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
}
module.exports = {
  info: (m, d) => write('info', m, d),
  warn: (m, d) => write('warn', m, d),
  error: (m, d) => write('error', m, d),
};
```

What each function does:

- `loadEnv(file)` reads `.env` if present (ignoring `ENOENT` when missing), strips matching quotes around values, and leaves existing `process.env` variables untouched. Notice the loopback guard right below it: refusing to bind `0.0.0.0` ensures nobody on a café Wi-Fi network can send USB device-control commands to your Mac.
- `write(level, message, details)` formats every log entry as single-line JSON with an ISO timestamp, routing `error` to `stderr` and `info`/`warn` to `stdout`.

### Write `src/lib/http.js`, `src/lib/validation.js`, and `src/storage/gpx.js`

`src/lib/http.js`
```javascript
const crypto = require('node:crypto');

function sendJson(res, status, value, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(JSON.stringify(value));
}

function sendError(res, error) {
  const status = Number.isInteger(error.status) ? error.status : 500;
  sendJson(res, status, { error: status < 500 ? error.message : 'The request could not be completed.' });
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > limit) reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
    });
    req.on('end', () => {
      try {
        const value = JSON.parse(body || '{}');
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        resolve(value);
      } catch {
        reject(Object.assign(new Error('Request must contain valid JSON.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map(part => part.trim().split(/=(.*)/s)).filter(pair => pair[0]).map(([key, value = '']) => [key, decodeURIComponent(value)])
  );
}

function safeEqual(left = '', right = '') {
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function setCookie(name, value, options = {}) {
  const pieces = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Strict'];
  if (options.httpOnly !== false) pieces.push('HttpOnly');
  if (options.secure) pieces.push('Secure');
  if (options.maxAge != null) pieces.push(`Max-Age=${options.maxAge}`);
  return pieces.join('; ');
}

module.exports = { sendJson, sendError, readBody, parseCookies, safeEqual, setCookie };
```

`src/lib/validation.js`
```javascript
function coordinate(input) {
  const latitude = Number(input?.latitude), longitude = Number(input?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw Object.assign(new Error('Enter latitude from −90 to 90 and longitude from −180 to 180.'), { status: 400 });
  }
  return { latitude, longitude };
}

function text(value, label, max = 120) {
  const result = String(value ?? '').trim();
  if (!result || result.length > max) {
    throw Object.assign(new Error(`${label} is required (maximum ${max} characters).`), { status: 400 });
  }
  return result;
}

module.exports = { coordinate, text };
```

`src/storage/gpx.js`
```javascript
function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' }[ch]));
}

function waypoint({ name, latitude, longitude, timestamp = new Date() }) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    throw new Error('Invalid GPS coordinates.');
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="GeoTeleport" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${latitude.toFixed(6)}" lon="${longitude.toFixed(6)}"><name>${escapeXml(name)}</name><time>${new Date(timestamp).toISOString()}</time></wpt></gpx>`;
}

module.exports = { waypoint };
```

What each function does:

- `sendError(res, error)` exposes `error.message` only for intentional `4xx` validation errors (`status < 500`), hiding internal `500` stack details behind `'The request could not be completed.'`.
- `readBody(req, limit)` enforces a 64 KB cap and requires the parsed JSON root to be a plain object (`!Array.isArray(value)`), rejecting primitives or arrays with HTTP `400`.
- `safeEqual(left, right)` checks buffer lengths first and then runs `crypto.timingSafeEqual` so CSRF token checks leak zero timing information.
- `setCookie(name, value, options)` defaults to `SameSite=Strict` and `HttpOnly` unless `httpOnly: false` is explicitly passed (used for the readable CSRF cookie).
- `coordinate(input)` converts `latitude` and `longitude` with `Number()`, rejects `NaN`, `Infinity`, or out-of-range degrees with HTTP `400`, and returns clean numbers.
- `text(value, label, max)` trims whitespace and rejects empty or overly long strings with a human-readable message naming `label`.
- `escapeXml(value)` & `waypoint(...)` escape `& < > " '` so place names like `"Ben & Jerry's"` produce valid GPX 1.1 XML files that Xcode and iOS simulators can import.

### Check

```bash
node -e "
const { coordinate } = require('./src/lib/validation');
const { waypoint } = require('./src/storage/gpx');
console.log(coordinate({ latitude: '35.6762', longitude: '139.6503' }));
console.log(waypoint({ name: 'Tokyo', latitude: 35.6762, longitude: 139.6503 }));
"
```

---

## 2. Databases: local SQLite & cloud Supabase

Write the local SQLite database (`src/db/client.js`, `migrations/`, `repositories/*`) for instant offline device queues, and the Supabase schema + store (`supabase/schema.sql`, `src/db/supabase-store.js`) for cloud accounts, paid Pro subscriptions, and bug reports.

By the end of this section jobs can be claimed atomically with lease timeouts in SQLite, and user subscriptions/bugs are protected by Row-Level Security in Supabase.

### Write the SQLite migration & client

`src/db/migrations/20261206100000_geoteleport_core.sql`
```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS geoteleport_favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  subtitle TEXT NOT NULL DEFAULT '' CHECK (length(subtitle) <= 160),
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS geoteleport_favorites_user_created ON geoteleport_favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS geoteleport_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('set_location','clear_location')),
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT null DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  worker_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS geoteleport_jobs_user_created ON geoteleport_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS geoteleport_jobs_claim ON geoteleport_jobs(status, created_at);
```

`src/db/client.js`
```javascript
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../lib/config');

fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
const filename = path.join(config.dataDir, 'geoteleport.sqlite');
const db = new DatabaseSync(filename);
fs.chmodSync(filename, 0o600);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
db.exec(fs.readFileSync(path.join(__dirname, 'migrations/20261206100000_geoteleport_core.sql'), 'utf8'));

module.exports = {
  db,
  filename,
  transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};
```

What each part does:

- `journal_mode = WAL` allows `server.js` to read job status at the exact same moment `worker.js` writes to the database without locking errors.
- `chmodSync(filename, 0o600)` restricts the SQLite file to your macOS user account.
- `transaction(fn)` uses `BEGIN IMMEDIATE`, which acquires a write lock up front so two workers can never claim the same queued job simultaneously.

### Write the three SQLite repositories

`src/db/repositories/users.js`
```javascript
const { db } = require('../client');
const { randomUUID, createHash } = require('node:crypto');

function hashToken(token) { return createHash('sha256').update(token).digest('hex'); }
function byEmail(email) { return db.prepare('SELECT id,email,password_hash FROM users WHERE email=? COLLATE NOCASE').get(email); }
function create(email, passwordHash) {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id,email,password_hash) VALUES (?,?,?)').run(id, email, passwordHash);
  return { id, email };
}
function createSession(userId, token, expiresAt) {
  db.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').run(hashToken(token), userId, expiresAt);
}
function findSession(token) {
  return db.prepare("SELECT u.id,u.email,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')").get(hashToken(token));
}
function deleteSession(token) { db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token)); }
function changePassword(email, passwordHash) { return db.prepare('UPDATE users SET password_hash=? WHERE email=? COLLATE NOCASE').run(passwordHash, email).changes; }

module.exports = { byEmail, create, createSession, findSession, deleteSession, changePassword };
```

`src/db/repositories/favorites.js`
```javascript
const { db } = require('../client');
const { randomUUID } = require('node:crypto');

async function list(user) {
  return db.prepare('SELECT id,user_id,name,subtitle,latitude,longitude,created_at FROM geoteleport_favorites WHERE user_id=? ORDER BY created_at DESC').all(user.id);
}
async function create(user, data) {
  const id = randomUUID();
  db.prepare('INSERT INTO geoteleport_favorites (id,user_id,name,subtitle,latitude,longitude) VALUES (?,?,?,?,?,?)').run(id, user.id, data.name, data.subtitle || '', data.latitude, data.longitude);
  return db.prepare('SELECT id,user_id,name,subtitle,latitude,longitude,created_at FROM geoteleport_favorites WHERE id=?').get(id);
}
async function remove(user, id) {
  db.prepare('DELETE FROM geoteleport_favorites WHERE id=? AND user_id=?').run(id, user.id);
}
module.exports = { list, create, remove };
```

`src/db/repositories/jobs.js`
```javascript
const { db, transaction } = require('../client');
const { randomUUID } = require('node:crypto');

async function list(user, limit = 50) {
  return db.prepare('SELECT id,job_type,json(payload) AS payload,status,attempts,error,created_at,started_at,finished_at FROM geoteleport_jobs WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(user.id, limit).map(job => ({ ...job, payload: JSON.parse(job.payload) }));
}
async function enqueue(user, jobType, payload) {
  const id = randomUUID();
  db.prepare('INSERT INTO geoteleport_jobs (id,user_id,job_type,payload,status) VALUES (?,?,?,?,?)').run(id, user.id, jobType, JSON.stringify(payload), 'queued');
  const job = db.prepare('SELECT id,job_type,json(payload) AS payload,status,created_at FROM geoteleport_jobs WHERE id=?').get(id);
  return { ...job, payload: JSON.parse(job.payload) };
}
async function claim(workerId) {
  return transaction(() => {
    const now = new Date().toISOString();
    db.prepare("UPDATE geoteleport_jobs SET status='failed',error='Worker lease expired after the final attempt.',finished_at=?,worker_id=NULL WHERE status='running' AND attempts>=max_attempts AND julianday(started_at) < julianday('now','-5 minutes')").run(now);
    const claimed = db.prepare("SELECT id FROM geoteleport_jobs WHERE status='queued' OR (status='running' AND attempts<max_attempts AND julianday(started_at) < julianday('now','-2 minutes')) ORDER BY created_at LIMIT 1").get();
    if (!claimed) return null;
    db.prepare("UPDATE geoteleport_jobs SET status='running',attempts=attempts+1,worker_id=?,started_at=?,error=NULL WHERE id=?").run(workerId, now, claimed.id);
    const job = db.prepare('SELECT *,json(payload) AS payload_json FROM geoteleport_jobs WHERE id=?').get(claimed.id);
    return { ...job, payload: JSON.parse(job.payload_json) };
  });
}
async function complete(jobId, workerId) {
  db.prepare("UPDATE geoteleport_jobs SET status='completed',error=NULL,finished_at=?,worker_id=NULL WHERE id=? AND worker_id=? AND status='running'").run(new Date().toISOString(), jobId, workerId);
}
async function fail(jobId, workerId, error) {
  db.prepare("UPDATE geoteleport_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,error=?,finished_at=CASE WHEN attempts>=max_attempts THEN ? ELSE NULL END,worker_id=NULL WHERE id=? AND worker_id=? AND status='running'").run(String(error?.message || error).slice(0, 500), new Date().toISOString(), jobId, workerId);
}
module.exports = { list, enqueue, claim, complete, fail };
```

What each function does:

- `hashToken(token)` in `users.js` stores only the SHA-256 hash of session cookies in SQLite, so reading the database file never reveals active session cookies.
- `findSession(token)` joins `sessions` to `users` and checks `expires_at > now` inside SQLite.
- `remove(user, id)` in `favorites.js` includes `AND user_id=?` so User A can never delete User B's saved place even if they guess its UUID.
- `claim(workerId)` in `jobs.js` runs inside `transaction(...)`: first it fails stuck jobs that exhausted `max_attempts` >5 minutes ago, then it picks either the oldest `queued` job or a crashed `running` job older than 2 minutes (`attempts < max_attempts`), increments `attempts`, and stamps `worker_id`.
- `fail(jobId, workerId, error)` puts the job back to `'queued'` when `attempts < max_attempts` so transient USB hiccups retry automatically, or marks it `'failed'` permanently on attempt 3.

### Write `supabase/schema.sql` and `src/db/supabase-store.js`

Paste `supabase/schema.sql` into the Supabase SQL Editor to create `profiles`, `subscriptions`, `favorites`, `location_jobs`, and `bug_reports` with `ENABLE` + `FORCE ROW LEVEL SECURITY`.

`src/db/supabase-store.js`
```javascript
'use strict';

const isJwt = (token) => typeof token === 'string' && token.split('.').length === 3;

function createSupabaseStore({
  url = process.env.SUPABASE_URL || '',
  anonKey = process.env.SUPABASE_ANON_KEY || '',
  serviceRoleKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  const baseUrl = String(url).replace(/\/+$/, '');

  function configured() {
    return Boolean(baseUrl && anonKey);
  }

  async function request(table, { method = 'GET', query = '', body = null, jwt = '', useServiceRole = false } = {}) {
    if (!configured()) return { ok: false, configured: false, data: null };
    const apiKey = useServiceRole && serviceRoleKey ? serviceRoleKey : anonKey;
    const bearer = useServiceRole && serviceRoleKey ? serviceRoleKey : (jwt || anonKey);
    const headers = {
      apikey: apiKey,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    };
    if (isJwt(bearer)) headers.Authorization = `Bearer ${bearer}`;
    const res = await fetchImpl(`${baseUrl}/rest/v1/${table}${query}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { ok: res.ok, status: res.status, configured: true, data };
  }

  async function authRequest(endpoint, { method = 'POST', body = null, accessToken = '' } = {}) {
    if (!configured()) return { ok: false, configured: false, data: null };
    const headers = { apikey: anonKey, 'Content-Type': 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const res = await fetchImpl(`${baseUrl}/auth/v1/${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { ok: res.ok, status: res.status, configured: true, data };
  }

  return {
    configured,
    authSignup: (email, password) => authRequest('signup', { body: { email, password } }),
    authSignin: (email, password) => authRequest('token?grant_type=password', { body: { email, password } }),
    authGetUser: (accessToken) => authRequest('user', { method: 'GET', accessToken }),
    async addBugReport(user, { title, description, page = '/dashboard.html' }) {
      return request('bug_reports', {
        method: 'POST',
        jwt: user?.accessToken || '',
        body: { user_id: user?.id || null, title, description, page },
      });
    },
    async getSubscription(user) {
      if (!user?.id) return null;
      const res = await request('subscriptions', {
        query: `?user_id=eq.${encodeURIComponent(user.id)}&select=*&limit=1`,
        jwt: user.accessToken || '',
      });
      return Array.isArray(res.data) ? res.data[0] || null : null;
    },
    async saveSubscription(userId, customerId, subscriptionId, status) {
      return request('subscriptions', {
        method: 'POST',
        query: '?on_conflict=user_id',
        useServiceRole: true,
        body: {
          user_id: userId,
          stripe_customer_id: customerId,
          stripe_subscription_id: subscriptionId,
          status,
          updated_at: new Date().toISOString(),
        },
      });
    },
  };
}

const defaultStore = createSupabaseStore();
module.exports = { createSupabaseStore, defaultStore };
```

What each function does:

- `isJwt(token)` checks whether a key has 3 dot-separated segments before adding `Authorization: Bearer`, keeping `sb_secret_...` keys strictly in `apikey`.
- `request(table, opts)` and `authRequest(endpoint, opts)` return `{ ok: false, configured: false }` cleanly when Supabase keys are blank so offline Mac users never hit network errors.
- `authSignup`, `authSignin`, and `authGetUser` talk to Supabase GoTrue (`/auth/v1/*`), while `getSubscription`, `saveSubscription`, and `addBugReport` manage cloud billing and support records.

---

## 3. Apple device control & the worker

Write the Xcode CLI wrapper (`src/integrations/apple-devices.js`), the job handler (`src/jobs/handlers/location.js`), and the background worker (`src/worker.js`).

By the end of this section a separate worker process discovers USB-connected iPhones and iOS Simulators and applies or clears GPS coordinates safely.

`src/integrations/apple-devices.js`
```javascript
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const exec = promisify(execFile);

async function xcrun(args, timeout = 20000) {
  try { return (await exec('/usr/bin/xcrun', args, { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout; }
  catch (error) { throw new Error(String(error.stderr || error.message || 'Apple developer tools are unavailable.').trim()); }
}

async function listSimulators() {
  const output = await xcrun(['simctl', 'list', 'devices', 'available', '-j']);
  const root = JSON.parse(output);
  const result = [];
  for (const [runtime, entries] of Object.entries(root.devices || {})) {
    if (!runtime.toLowerCase().includes('ios')) continue;
    for (const device of entries) {
      if (device.isAvailable === false || !device.udid || !device.name) continue;
      result.push({ id: device.udid, name: device.name, kind: 'simulator', state: device.state || 'Unknown', osVersion: runtime.replace(/^.*iOS-/, 'iOS ').replaceAll('-', '.') });
    }
  }
  return result;
}

async function listPhysicalDevices() {
  const file = path.join(os.tmpdir(), `geoteleport-devices-${process.pid}.json`);
  try {
    await xcrun(['devicectl', 'list', 'devices', '--omit-deprecated-fields-in-json', '--timeout=8', `--json-output=${file}`], 12000);
    const root = JSON.parse(await fs.readFile(file, 'utf8'));
    return (root.result?.devices || []).flatMap(entry => {
      const props = entry.properties || {}, hardware = props.hardware || {}, state = props.state || {}, connection = props.connection || {};
      if (hardware.reality !== 'physical') return [];
      const id = hardware.udid || entry.identifier;
      if (!id) return [];
      return [{ id, name: state.name || hardware.marketingName || 'iPhone or iPad', kind: 'device', state: connection.state || 'Paired', osVersion: props.software?.osVersionNumber?.stringValue || 'iOS' }];
    });
  } finally { await fs.rm(file, { force: true }); }
}

async function list() {
  if (process.platform !== 'darwin') throw Object.assign(new Error('Device discovery runs on the Mac paired with your iOS devices.'), { status: 503 });
  const results = await Promise.allSettled([listSimulators(), listPhysicalDevices()]);
  const simulators = results[0].status === 'fulfilled' ? results[0].value : [];
  const physical = results[1].status === 'fulfilled' ? results[1].value : [];
  if (!simulators.length && !physical.length && results.every(result => result.status === 'rejected')) {
    throw new Error('Xcode device tools could not find devices. Install Xcode and try again.');
  }
  return [...physical, ...simulators];
}

async function setLocation(job) {
  const { deviceId, deviceKind, latitude, longitude } = job.payload;
  if (deviceKind === 'simulator') return xcrun(['simctl', 'location', deviceId, 'set', `${latitude},${longitude}`], 60000);
  return xcrun(['devicectl', 'device', 'simulate', 'location', 'coordinate', `--device=${deviceId}`, `--latitude=${latitude}`, `--longitude=${longitude}`, '--timeout=15'], 30000);
}

async function clearLocation(job) {
  const { deviceId, deviceKind } = job.payload;
  const args = deviceKind === 'simulator'
    ? ['simctl', 'location', deviceId, 'clear']
    : ['devicectl', 'device', 'simulate', 'location', 'clear', `--device=${deviceId}`, '--timeout=15'];
  return xcrun(args, 30000);
}

module.exports = { list, setLocation, clearLocation };
```

What each function does:

- `xcrun(args, timeout)` uses `execFile` (never `exec` with a shell string, making shell-command injection impossible even if a device ID contained `; rm -rf`).
- `listSimulators()` runs `xcrun simctl list devices available -j` and extracts available iOS simulator UDIDs and OS versions.
- `listPhysicalDevices()` runs `xcrun devicectl list devices --json-output=...`, filters `hardware.reality === 'physical'`, and deletes the temp JSON file in `finally`.
- `list()` runs both discovery queries in parallel with `Promise.allSettled` so a physical-device timeout does not hide running Simulators, placing physical iPhones first.
- `setLocation(job)` & `clearLocation(job)` call `simctl location` for Simulators or `devicectl device simulate location` for physical iOS 17+ devices.

### Write the job handler and worker

`src/jobs/handlers/location.js`
```javascript
const devices = require('../../integrations/apple-devices');

async function handle(job) {
  const id = job.payload?.deviceId;
  const kind = job.payload?.deviceKind;
  if (!id || !['simulator', 'device'].includes(kind)) throw new Error('The saved job has an invalid device target.');
  const available = await devices.list();
  if (!available.some(device => device.id === id && device.kind === kind)) {
    throw new Error(`${job.payload.deviceName || 'The selected device'} is no longer connected.`);
  }
  if (job.job_type === 'set_location') return devices.setLocation(job);
  if (job.job_type === 'clear_location') return devices.clearLocation(job);
  throw new Error(`Unsupported GeoTeleport job type: ${job.job_type}`);
}
module.exports = { handle };
```

`src/worker.js`
```javascript
const { randomUUID } = require('node:crypto');
const queue = require('./db/repositories/jobs');
const { handle } = require('./jobs/handlers/location');
const logger = require('./lib/logger');
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const workerId = randomUUID();
let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });

async function run() {
  logger.info('GeoTeleport worker started', { workerId });
  while (!stopping) {
    try {
      const job = await queue.claim(workerId);
      if (!job) { await pause(1000); continue; }
      try {
        await handle(job);
        await queue.complete(job.id, workerId);
        logger.info('Location job completed', { jobId: job.id, type: job.job_type });
      } catch (error) {
        await queue.fail(job.id, workerId, error);
        logger.error('Location job attempt failed', { jobId: job.id, error: error.message });
      }
    } catch (error) {
      logger.error('Worker queue poll failed', { error: error.message });
      await pause(3000);
    }
  }
  logger.info('GeoTeleport worker stopped', { workerId });
}
run();
```

What each function does:

- `handle(job)` re-verifies that the target iPhone or Simulator is still connected right before running `setLocation` or `clearLocation`, producing a clear error if the USB cable was unplugged while queued.
- `run()` traps `SIGINT` and `SIGTERM` so `Ctrl+C` or `docker compose stop` lets any in-flight USB command finish cleanly before exiting.

---

## 4. Services, Auth, Stripe, AI & HTTP server

Build the four service files (`locations.js`, `location-jobs.js`, `billing.js`, `support.js`), the AI switch (`src/ai/index.js`), Stripe (`stripe.js`), hybrid auth (`src/api/auth.js`), thin routes (`src/api/routes.js`), and `src/server.js`.

By the end of this section `src/api/routes.js` has zero direct `src/db/` imports, browser `POST` calls enforce CSRF, and Stripe webhooks update paid user status in Supabase.

### Write `src/services/locations.js` and `src/services/location-jobs.js`

`src/services/locations.js`
```javascript
const favorites = require('../db/repositories/favorites');
const { coordinate, text } = require('../lib/validation');

const presets = [
  ['Shibuya Crossing', 'Tokyo, Japan', 35.659494, 139.700556],
  ['Central Park (Bethesda Terrace)', 'New York, USA', 40.773841, -73.970846],
  ['Pier 39', 'San Francisco, USA', 37.808673, -122.409821],
  ['Myeongdong', 'Seoul, South Korea', 37.563656, 126.982969],
  ['Big Ben & Westminster', 'London, UK', 51.500729, -0.124625],
  ['Eiffel Tower', 'Paris, France', 48.858370, 2.294481],
  ['Taipei 101', 'Taipei, Taiwan', 25.033964, 121.564468],
  ['Marina Bay Sands', 'Singapore', 1.283400, 103.860700],
  ['Sydney Opera House', 'Sydney, Australia', -33.856784, 151.215297],
].map(([name, subtitle, latitude, longitude]) => ({ id: `${latitude},${longitude}`, name, subtitle, latitude, longitude }));

async function list(user) { return { presets, favorites: await favorites.list(user) }; }
async function save(user, input) {
  const point = coordinate(input);
  const name = text(input.name, 'Place name', 120);
  return favorites.create(user, { ...point, name, subtitle: String(input.subtitle || '').trim().slice(0, 160) });
}
async function remove(user, id) { return favorites.remove(user, id); }
module.exports = { list, save, remove };
```

`src/services/location-jobs.js`
```javascript
const jobs = require('../db/repositories/jobs');
const { coordinate, text } = require('../lib/validation');
const devices = require('../integrations/apple-devices');

async function enqueue(user, input) {
  const deviceId = text(input.deviceId, 'Device', 80);
  const deviceKind = input.deviceKind;
  if (!['simulator', 'device'].includes(deviceKind)) throw Object.assign(new Error('Choose a supported iOS device.'), { status: 400 });
  const found = (await devices.list()).find(item => item.id === deviceId && item.kind === deviceKind);
  if (!found) throw Object.assign(new Error('That device is not currently available. Refresh the device list and try again.'), { status: 409 });
  const action = input.action === 'clear' ? 'clear_location' : 'set_location';
  const payload = { deviceId, deviceKind, deviceName: found.name };
  if (action === 'set_location') Object.assign(payload, coordinate(input));
  return jobs.enqueue(user, action, payload);
}
async function list(user) { return jobs.list(user); }
module.exports = { enqueue, list };
```

What each function does:

- `list(user)`, `save(user, input)`, and `remove(user, id)` in `locations.js` combine built-in landmark presets with user-saved coordinates validated through `coordinate()` and `text()`.
- `enqueue(user, input)` in `location-jobs.js` checks that the chosen device is currently connected (`409 Conflict` if unplugged), validates coordinates only when setting a location (`clear` needs none), and inserts a `queued` job for `src/worker.js`.

### Write `src/ai/index.js`, `stripe.js`, `billing.js`, and `support.js`

- `src/ai/index.js` exports `settings()` and `chat({ message, provider, fetchImpl })` switching across `'openai'`, `'anthropic'`, and `'gemini'`, returning a helpful USB/Developer Mode fallback reply when no API key is configured.
- `src/integrations/payments/stripe.js` exports `createCheckoutSession(...)` and `verifyWebhook(rawBody, signatureHeader, secret)`.
- `src/services/billing.js` exports `getBillingStatus(user)`, `createCheckout(user, opts)`, `handleWebhook(raw, signature)`, and `isSupabaseConfigured()`.
- `src/services/support.js` exports `submitBug(user, input)`, `askSupport({ message, provider })`, and `isAiConfigured()`.

### Write `src/api/routes.js` and `src/server.js`

`src/api/routes.js`
```javascript
'use strict';

const authApi = require('./auth');
const locations = require('../services/locations');
const locationJobs = require('../services/location-jobs');
const billing = require('../services/billing');
const support = require('../services/support');
const devices = require('../integrations/apple-devices');
const { readBody, sendJson } = require('../lib/http');
const { waypoint } = require('../storage/gpx');

async function route(req, res, pathname) {
  if (pathname.startsWith('/api/auth/')) return authApi.route(req, res, pathname);
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      databaseConfigured: require('../lib/config').databaseReady,
      supabaseConfigured: billing.isSupabaseConfigured(),
      billingConfigured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID),
      aiConfigured: support.isAiConfigured(),
    });
  }
  if (!pathname.startsWith('/api/')) return null;

  if (req.method === 'POST' && pathname === '/api/billing/webhook') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    return sendJson(res, 200, await billing.handleWebhook(raw, req.headers['stripe-signature']));
  }
  if (req.method === 'POST' && pathname === '/api/bugs') {
    const user = await authApi.currentUser(req, res).catch(() => null);
    const report = await support.submitBug(user, await readBody(req));
    return sendJson(res, 201, { ok: true, report });
  }
  if (req.method === 'POST' && pathname === '/api/chat') {
    const input = await readBody(req);
    const result = await support.askSupport({ message: input.message, provider: input.provider });
    return sendJson(res, 200, { ok: true, ...result });
  }

  const user = await authApi.requireUser(req, res);
  if (req.method === 'GET' && pathname === '/api/billing/status') return sendJson(res, 200, await billing.getBillingStatus(user));
  if (req.method === 'POST' && pathname === '/api/billing/checkout') {
    const input = await readBody(req);
    const origin = process.env.APP_BASE_URL || `http://${req.headers.host || '127.0.0.1:8787'}`;
    const result = await billing.createCheckout(user, { priceId: input.priceId, origin });
    if (!result.configured) return sendJson(res, 503, { error: result.error, configured: false });
    if (result.error) return sendJson(res, 502, { error: result.error });
    return sendJson(res, 200, { ok: true, id: result.id, url: result.url });
  }
  if (req.method === 'GET' && pathname === '/api/export/gpx') {
    const url = new URL(req.url, require('../lib/config').appBaseUrl);
    const document = waypoint({
      name: url.searchParams.get('name') || 'GeoTeleport location',
      latitude: Number(url.searchParams.get('latitude')),
      longitude: Number(url.searchParams.get('longitude')),
    });
    res.writeHead(200, {
      'Content-Type': 'application/gpx+xml; charset=utf-8',
      'Content-Disposition': 'attachment; filename="geoteleport-location.gpx"',
      'Cache-Control': 'no-store',
    });
    return res.end(document);
  }
  if (req.method === 'GET' && pathname === '/api/devices') return sendJson(res, 200, { devices: await devices.list() });
  if (req.method === 'GET' && pathname === '/api/locations') return sendJson(res, 200, await locations.list(user));
  if (req.method === 'POST' && pathname === '/api/locations') return sendJson(res, 201, { favorite: await locations.save(user, await readBody(req)) });
  if (req.method === 'DELETE' && pathname.startsWith('/api/locations/')) {
    await locations.remove(user, decodeURIComponent(pathname.slice('/api/locations/'.length)));
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === 'GET' && pathname === '/api/jobs') return sendJson(res, 200, { jobs: await locationJobs.list(user) });
  if (req.method === 'POST' && pathname === '/api/jobs') return sendJson(res, 202, { job: await locationJobs.enqueue(user, await readBody(req)) });
  return sendJson(res, 404, { error: 'Route not found.' });
}

module.exports = { route };
```

In `src/server.js`, notice the single-line CSRF check:

```javascript
if (req.method !== 'GET' && req.method !== 'HEAD' && url.pathname.startsWith('/api/') && url.pathname !== '/api/billing/webhook') {
  requireCsrf(req);
}
```

Why exempt `/api/billing/webhook`? Browser requests carry the `gt_csrf` cookie; Stripe's webhook server does not, and proves authenticity through `stripe-signature` HMAC verification instead.

---

## 5. Native Swift Mac app (`Sources/`)

The native SwiftUI desktop app (`GeoTeleport.app`) compiles from `Package.swift` and splits into two targets:

- `Sources/Shared/`:
  - `Models.swift` — `distanceMeters(to:)` (Haversine formula), `toGPXDocument(name:)`, `suggestedCooldownDescription(distanceMeters:)`, and `parse(_:)` (parses `"35.6595, 139.7005"` or DMS coordinates).
  - `SearchService.swift` — Wraps Apple `MKLocalSearchCompleter` (`updateQuery`, `resolve`, `reverseGeocode`) for live autocomplete without third-party map keys.
  - `KeychainQuotaStore.swift` — Stores signed quota ledgers (`load`, `save`, `computeSignature`, `verify`) in macOS Keychain.
  - `StoreManager.swift` — Apple StoreKit 2 (`loadProducts`, `purchaseMonthlySubscription`, `restorePurchases`, `observeTransactionUpdates`).
- `Sources/GeoTeleportMac/`:
  - `DeviceService.swift` — Native Swift counterpart to `apple-devices.js` (`discoverDevices`, `teleport`, `clearSimulation`, `enableOrRevealDeveloperMode`, `rebootPhysicalDevice`).
  - `MacBonjourServer.swift` — Local `NWListener` Bonjour bridge (`start`, `stop`, `handleConnection`).
  - `MacViewModel.swift` & `GeoTeleportApp.swift` — Main `@MainActor` state object and split-view map window.

Build and package the downloadable `.zip` into `public/downloads/`:

```bash
./build.sh && ./package-app.sh
```

---

## 6. Evals, Docker & dashboard

Run all 10 automated checks with `npm test`, or launch the server and worker side by side.

```bash
npm test
```

| Check | Expected |
|---|---|
| `coordinate({ latitude: 95, longitude: 139 })` | Throws HTTP `400` |
| `waypoint({ name: 'Tokyo', latitude: 35.6762, longitude: 139.6503 })` | Valid GPX 1.1 XML |
| `routes.js` direct DB check | Passes (`0` direct `../db/` imports) |
| `supabase/schema.sql` RLS check | `ENABLE` + `FORCE ROW LEVEL SECURITY` on all 5 user tables |
| All 10 tests | `pass 10`, `fail 0` |

Run locally in two terminals and open `http://127.0.0.1:8787`:

```bash
npm run dev      # Terminal 1: HTTP portal + static dashboard
npm run worker   # Terminal 2: USB / Simulator device worker
```
