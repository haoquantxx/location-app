'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createAuthAdapter } = require('./lib/auth-adapter');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const COPY = JSON.parse(fs.readFileSync(path.join(ROOT, 'copy.json'), 'utf8'));

loadEnvFile(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT || 8790);
const HOST = process.env.HOST || '127.0.0.1';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

function adapterFromEnv(fetchImpl) {
  return createAuthAdapter({
    supabaseUrl: process.env.SUPABASE_URL || '',
    anonKey: process.env.SUPABASE_ANON_KEY || '',
    fetchImpl,
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const PAGE_ROUTES = {
  '/': 'index.html',
  '/signin': 'signin.html',
  '/signup': 'signup.html',
  '/forgot-password': 'forgot-password.html',
  '/reset-password': 'reset-password.html',
  '/check-email': 'check-email.html',
  '/verify-email': 'verify-email.html',
  '/waitlist/confirmed': 'waitlist-confirmed.html',
  '/account': 'account.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/contact': 'contact.html',
};

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx < 1) return;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function cookieFlags(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '');
  const secure = proto === 'https' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

function setSessionCookies(req, res, session) {
  const flags = cookieFlags(req);
  const cookies = [];
  if (session && session.accessToken) {
    cookies.push(`la_at=${encodeURIComponent(session.accessToken)}; ${flags}; Max-Age=${Number(session.expiresIn || 3600)}`);
  }
  if (session && session.refreshToken) {
    cookies.push(`la_rt=${encodeURIComponent(session.refreshToken)}; ${flags}; Max-Age=2592000`);
  }
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
}

function clearSessionCookies(req, res) {
  const flags = cookieFlags(req);
  res.setHeader('Set-Cookie', [
    `la_at=; ${flags}; Max-Age=0`,
    `la_rt=; ${flags}; Max-Age=0`,
  ]);
}

function send(res, status, body, headers = {}) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body || '');
  res.writeHead(status, {
    'Content-Length': payload.length,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    ...headers,
  });
  res.end(payload);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8' });
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1e6) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function safePublicPath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const resolved = path.normalize(path.join(PUBLIC, decoded));
  if (!resolved.startsWith(PUBLIC)) return null;
  return resolved;
}

async function currentUser(adapter, req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let access = cookies.la_at;
  let user = access ? await adapter.getUser(access) : null;
  if (!user && cookies.la_rt) {
    const session = await adapter.refresh(cookies.la_rt);
    if (session && session.accessToken) {
      setSessionCookies(req, res, session);
      user = session.user || await adapter.getUser(session.accessToken);
      access = session.accessToken;
    }
  }
  return user ? { user, accessToken: access } : null;
}

function createServer(options = {}) {
  const adapter = options.adapter || adapterFromEnv(options.fetchImpl);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = url.pathname;

      if (pathname === '/copy.json' && req.method === 'GET') {
        return send(res, 200, JSON.stringify(COPY), { 'Content-Type': 'application/json; charset=utf-8' });
      }

      if (pathname === '/api/session' && req.method === 'GET') {
        if (!adapter.configured) {
          return sendJson(res, 200, { configured: false, user: null, billingEnabled: billingEnabled() });
        }
        const current = await currentUser(adapter, req, res);
        return sendJson(res, 200, {
          configured: true,
          user: current ? current.user : null,
          billingEnabled: billingEnabled(),
        });
      }

      if (pathname === '/waitlist' && req.method === 'POST') {
        return handleWaitlist(adapter, req, res);
      }

      if (pathname === '/account/delete' && req.method === 'POST') {
        return handleAccountDelete(adapter, req, res);
      }

      if (pathname.startsWith('/api/')) {
        return handleApi(adapter, req, res, url);
      }

      if (pathname === '/account' && (req.method === 'GET' || req.method === 'HEAD')) {
        if (adapter.configured) {
          const current = await currentUser(adapter, req, res);
          if (!current) return redirect(res, '/signin?product=location-app&intent=waitlist');
        }
      }

      if ((pathname === '/app' || pathname === '/waitlist/confirmed') && (req.method === 'GET' || req.method === 'HEAD')) {
        if (adapter.configured) {
          const current = await currentUser(adapter, req, res);
          if (!current) return redirect(res, '/signin?product=location-app&intent=waitlist');
        }
        if (pathname === '/app') {
          return redirect(res, '/waitlist/confirmed?product=location-app');
        }
      }

      if (PAGE_ROUTES[pathname] && (req.method === 'GET' || req.method === 'HEAD')) {
        const filePath = path.join(PUBLIC, PAGE_ROUTES[pathname]);
        const html = fs.readFileSync(filePath);
        return send(res, 200, html, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': csp(),
        });
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        const filePath = safePublicPath(pathname);
        if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath);
          return send(res, 200, fs.readFileSync(filePath), {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=86400',
          });
        }
      }

      send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    } catch (error) {
      sendJson(res, 500, { error: 'server_error' });
    }
  });
}

function csp() {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

async function handleApi(adapter, req, res, url) {
  if (!adapter.configured && url.pathname !== '/api/session') {
    return sendJson(res, 503, { error: 'not_configured', message: COPY.auth.notOpen });
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  if (url.pathname === '/api/auth/signup' && req.method === 'POST') {
    const body = await readBody(req);
    const email = String(body.email || '').trim();
    const password = String(body.password || '');
    if (!email || !password) return sendJson(res, 400, { error: 'invalid_input' });
    const result = await adapter.signUp({ email, password });
    if (!result.ok) return sendJson(res, result.code === 'rate_limited' ? 429 : 400, result);
    if (result.session) setSessionCookies(req, res, result.session);
    return sendJson(res, 200, {
      ok: true,
      needsConfirmation: result.needsConfirmation,
      user: result.session ? result.session.user : { email },
    });
  }

  if (url.pathname === '/api/auth/signin' && req.method === 'POST') {
    const body = await readBody(req);
    const result = await adapter.signIn({
      email: String(body.email || '').trim(),
      password: String(body.password || ''),
    });
    if (!result.ok) {
      const status = result.code === 'rate_limited' ? 429 : 401;
      return sendJson(res, status, { ok: false, code: result.code, message: COPY.auth.genericSignInError });
    }
    setSessionCookies(req, res, result.session);
    return sendJson(res, 200, { ok: true, user: result.session.user });
  }

  if (url.pathname === '/api/auth/signout' && req.method === 'POST') {
    const cookies = parseCookies(req.headers.cookie);
    await adapter.signOut(cookies.la_at);
    clearSessionCookies(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname === '/api/auth/forgot' && req.method === 'POST') {
    const body = await readBody(req);
    const base = process.env.APP_BASE_URL || '';
    await adapter.forgotPassword({
      email: String(body.email || '').trim(),
      redirectTo: base ? `${base.replace(/\/+$/, '')}/reset-password` : undefined,
    });
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname === '/api/auth/reset' && req.method === 'POST') {
    const body = await readBody(req);
    const token = String(body.accessToken || '');
    const result = await adapter.resetPassword({ accessToken: token, password: String(body.password || '') });
    if (!result.ok) return sendJson(res, 400, result);
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname === '/api/auth/verify' && req.method === 'POST') {
    const body = await readBody(req);
    const result = await adapter.verifyEmail({
      tokenHash: String(body.tokenHash || ''),
      type: String(body.type || 'signup'),
    });
    if (!result.ok) return sendJson(res, 400, result);
    if (result.session) setSessionCookies(req, res, result.session);
    return sendJson(res, 200, { ok: true, user: result.session && result.session.user });
  }

  sendJson(res, 404, { error: 'not_found' });
}

function billingEnabled() {
  return String(process.env.BILLING_ENABLED || '0') === '1';
}

async function handleWaitlist(adapter, req, res) {
  if (!adapter.configured) {
    return sendJson(res, 503, { ok: false, code: 'not_open', message: COPY.auth.waitlistNotOpen });
  }
  const current = await currentUser(adapter, req, res);
  if (!current) return sendJson(res, 401, { error: 'signed_out' });
  const body = await readBody(req);
  if (body.email) {
    return sendJson(res, 400, { ok: false, code: 'no_email_field' });
  }
  const product = String(body.product || body.p_product || 'location-app');
  const cookies = parseCookies(req.headers.cookie);
  const alreadyJoined = cookies.la_wl === product;
  const result = await adapter.joinWaitlist(product, {
    accessToken: current.accessToken,
    alreadyJoined,
  });
  if (!result.ok) {
    const status = result.code === 'not_open' ? 503 : 502;
    return sendJson(res, status, { ok: false, code: result.code, message: COPY.auth.waitlistNotOpen });
  }
  const flags = cookieFlags(req);
  const existing = res.getHeader('Set-Cookie');
  const nextCookie = `la_wl=${encodeURIComponent(product)}; ${flags}; Max-Age=2592000`;
  res.setHeader('Set-Cookie', existing ? [].concat(existing, nextCookie) : nextCookie);
  return sendJson(res, 200, { ok: true, status: result.status || (alreadyJoined ? 'already_on_list' : 'added') });
}

async function handleAccountDelete(adapter, req, res) {
  if (!adapter.configured) {
    return sendJson(res, 503, { ok: false, code: 'not_available', message: 'Account deletion is not available yet.' });
  }
  const current = await currentUser(adapter, req, res);
  if (!current) return sendJson(res, 401, { error: 'signed_out' });
  const body = await readBody(req);
  const typed = String(body.confirm || '').trim();
  const password = String(body.password || '');
  if (typed !== 'DELETE' && !password) {
    return sendJson(res, 400, { ok: false, code: 'reconfirm_required', message: 'Type DELETE or re-enter your password to confirm.' });
  }
  const result = await adapter.deleteAccount({
    accessToken: current.accessToken,
    email: current.user.email,
    password: password || undefined,
  });
  if (!result.ok) {
    const message = result.code === 'reconfirm_failed'
      ? "Email or password didn't match."
      : 'Account deletion is not available yet.';
    return sendJson(res, result.code === 'reconfirm_failed' ? 401 : 503, { ok: false, code: result.code, message });
  }
  await adapter.signOut(current.accessToken);
  clearSessionCookies(req, res);
  return sendJson(res, 200, { ok: true });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    process.stdout.write(`location app front page on http://${HOST}:${PORT}\n`);
  });
}

module.exports = { createServer, adapterFromEnv, COPY };
