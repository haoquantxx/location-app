'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createAuthAdapter } = require('./lib/auth-adapter');
const {
  CSRF_COOKIE,
  WAITLIST_COOKIE,
  randomToken,
  parseCookies,
  originAllowed,
  csrfCookieFlags,
  sessionCookieFlags,
  csrfMatches,
  clientIp,
  createRateLimiter,
} = require('./lib/security');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const BILLING_DIR = path.join(ROOT, 'billing');
const COPY = JSON.parse(fs.readFileSync(path.join(ROOT, 'copy.json'), 'utf8'));
const PRODUCT = 'location-app';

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
  '/waitlist': 'waitlist.html',
  '/waitlist/confirmed': 'waitlist-confirmed.html',
  '/account': 'account.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/contact': 'contact.html',
  '/auth/confirm': 'auth-confirm.html',
};

const BILLING_STATIC = new Set([
  '/css/billing.css',
  '/js/billing.js',
  '/billing/coming-soon.html',
]);

function billingEnabled() {
  return String(process.env.BILLING_ENABLED || '0') === '1';
}

function appBaseUrl() {
  return String(process.env.APP_BASE_URL || '').replace(/\/+$/, '');
}

function confirmRedirect(intentWaitlist) {
  const base = appBaseUrl();
  const pathName = intentWaitlist ? '/auth/confirm?intent=waitlist' : '/auth/confirm';
  return base ? `${base}${pathName}` : undefined;
}

function appendCookies(res, cookies) {
  const next = [].concat(cookies).filter(Boolean);
  if (!next.length) return;
  const existing = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', existing ? [].concat(existing, next) : next);
}

function setSessionCookies(req, res, session) {
  const flags = sessionCookieFlags(req);
  const cookies = [];
  if (session && session.accessToken) {
    cookies.push(`la_at=${encodeURIComponent(session.accessToken)}; ${flags}; Max-Age=${Number(session.expiresIn || 3600)}`);
  }
  if (session && session.refreshToken) {
    cookies.push(`la_rt=${encodeURIComponent(session.refreshToken)}; ${flags}; Max-Age=2592000`);
  }
  appendCookies(res, cookies);
}

function clearSessionCookies(req, res) {
  const flags = sessionCookieFlags(req);
  appendCookies(res, [
    `la_at=; ${flags}; Max-Age=0`,
    `la_rt=; ${flags}; Max-Age=0`,
    `${WAITLIST_COOKIE}=; ${flags}; Max-Age=0`,
  ]);
}

function ensureCsrf(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let token = String(cookies[CSRF_COOKIE] || '');
  if (!/^[a-f0-9]{64}$/.test(token)) {
    token = randomToken();
    appendCookies(res, `${CSRF_COOKIE}=${encodeURIComponent(token)}; ${csrfCookieFlags(req)}; Max-Age=86400`);
  }
  return token;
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
      const type = String(req.headers['content-type'] || '');
      if (type.includes('application/x-www-form-urlencoded')) {
        const params = new URLSearchParams(raw);
        const out = {};
        for (const [key, value] of params.entries()) out[key] = value;
        return resolve(out);
      }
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

function isBillingPath(pathname) {
  return pathname.startsWith('/api/billing')
    || pathname.startsWith('/billing/')
    || BILLING_STATIC.has(pathname);
}

function isAppPath(pathname) {
  return pathname === '/app'
    || pathname.startsWith('/app/')
    || pathname === '/dashboard'
    || pathname === '/dashboard.html'
    || pathname.startsWith('/dashboard/');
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

function injectHtml(html, { csrf, user, waitlistState, billing }) {
  let out = String(html);
  if (!out.includes('name="csrf-token"')) {
    out = out.replace('</head>', `  <meta name="csrf-token" content="${csrf}">\n</head>`);
  } else {
    out = out.replace(/<meta name="csrf-token" content="[^"]*">/, `<meta name="csrf-token" content="${csrf}">`);
  }
  const signedIn = user ? 'true' : 'false';
  if (out.includes('data-signed-in=')) {
    out = out.replace(/data-signed-in="[^"]*"/, `data-signed-in="${signedIn}"`);
  } else {
    out = out.replace('<body', `<body data-signed-in="${signedIn}"`);
  }
  if (waitlistState) {
    if (out.includes('data-server-state=')) {
      out = out.replace(/data-server-state="[^"]*"/, `data-server-state="${waitlistState}"`);
    } else {
      out = out.replace('data-waitlist-confirmed', `data-waitlist-confirmed data-server-state="${waitlistState}"`);
    }
  }
  if (billing) {
    const snippetPath = path.join(BILLING_DIR, 'coming-soon.html');
    if (fs.existsSync(snippetPath)) {
      const snippet = fs.readFileSync(snippetPath, 'utf8');
      out = out.replace('<!-- billing-slot -->', snippet);
      if (!out.includes('/css/billing.css')) {
        out = out.replace('</head>', '  <link rel="stylesheet" href="/css/billing.css">\n</head>');
      }
      if (!out.includes('/js/billing.js')) {
        out = out.replace('</body>', '  <script src="/js/billing.js"></script>\n</body>');
      }
    }
  } else {
    out = out.replace('<!-- billing-slot -->', '');
  }
  return out;
}

function createServer(options = {}) {
  const adapter = options.adapter || adapterFromEnv(options.fetchImpl);
  const waitlistByUser = options.waitlistByUser || new Map();
  const waitlistLimiter = options.waitlistLimiter || createRateLimiter();

  async function waitlistStateFor(current) {
    if (!current || !current.user || !current.user.id) return 'not-joined';
    const remembered = waitlistByUser.get(current.user.id);
    if (remembered && remembered.onList) {
      return remembered.already ? 'already' : 'new';
    }
    if (adapter.lookupWaitlist) {
      try {
        const lookup = await adapter.lookupWaitlist(PRODUCT, {
          accessToken: current.accessToken,
          userId: current.user.id,
        });
        if (lookup && lookup.ok) {
          if (lookup.onList) {
            waitlistByUser.set(current.user.id, { onList: true, already: true, status: 'already_on_list' });
            return 'already';
          }
          return 'not-joined';
        }
      } catch {
        // Fall through to the in-memory record for this user.
      }
    }
    return remembered && remembered.onList ? (remembered.already ? 'already' : 'new') : 'not-joined';
  }

  async function requireStateChange(req, res, body) {
    if (!originAllowed(req)) {
      sendJson(res, 403, { ok: false, code: 'bad_origin', message: 'This request was blocked.' });
      return false;
    }
    if (!csrfMatches(req, body)) {
      sendJson(res, 403, { ok: false, code: 'bad_csrf', message: 'This request was blocked.' });
      return false;
    }
    return true;
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      if (!billingEnabled() && isBillingPath(pathname)) {
        return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      }

      if (pathname === '/copy.json' && method === 'GET') {
        return send(res, 200, JSON.stringify(COPY), { 'Content-Type': 'application/json; charset=utf-8' });
      }

      if (pathname === '/api/session' && method === 'GET') {
        const csrf = ensureCsrf(req, res);
        if (!adapter.configured) {
          return sendJson(res, 200, { configured: false, user: null, csrf });
        }
        const current = await currentUser(adapter, req, res);
        return sendJson(res, 200, {
          configured: true,
          user: current ? current.user : null,
          csrf,
        });
      }

      if (pathname === '/api/waitlist' && method === 'GET') {
        if (!adapter.configured) {
          return sendJson(res, 503, { ok: false, code: 'not_open', message: COPY.auth.waitlistNotOpen });
        }
        const current = await currentUser(adapter, req, res);
        if (!current) return sendJson(res, 401, { error: 'signed_out' });
        const state = await waitlistStateFor(current);
        return sendJson(res, 200, {
          ok: true,
          onList: state === 'new' || state === 'already',
          already: state === 'already',
          state,
        });
      }

      if ((pathname === '/signup' || pathname === '/api/auth/signup') && method === 'POST') {
        return handleSignup(adapter, req, res, requireStateChange);
      }

      if (pathname === '/waitlist' && method === 'POST') {
        return handleWaitlist(adapter, req, res, {
          requireStateChange,
          waitlistByUser,
          waitlistLimiter,
        });
      }

      if (pathname === '/account/delete' && method === 'POST') {
        return handleAccountDelete(adapter, req, res, requireStateChange);
      }

      if (pathname.startsWith('/api/')) {
        return handleApi(adapter, req, res, url, requireStateChange);
      }

      if (isAppPath(pathname) && (method === 'GET' || method === 'HEAD')) {
        if (adapter.configured) {
          const current = await currentUser(adapter, req, res);
          if (current) return redirect(res, '/waitlist/confirmed?product=location-app');
        }
        return redirect(res, '/');
      }

      if ((pathname === '/account' || pathname === '/waitlist/confirmed' || pathname === '/waitlist') && (method === 'GET' || method === 'HEAD')) {
        if (adapter.configured) {
          const current = await currentUser(adapter, req, res);
          if (!current) return redirect(res, '/signin?product=location-app&intent=waitlist');
        } else if (pathname === '/account' || pathname === '/waitlist/confirmed' || pathname === '/waitlist') {
          return redirect(res, '/signin?product=location-app&intent=waitlist');
        }
      }

      if (pathname === '/auth/confirm' && (method === 'GET' || method === 'HEAD')) {
        return handleAuthConfirm(adapter, req, res, url, waitlistByUser);
      }

      if (PAGE_ROUTES[pathname] && (method === 'GET' || method === 'HEAD')) {
        const csrf = ensureCsrf(req, res);
        const current = adapter.configured ? await currentUser(adapter, req, res) : null;
        let waitlistState = '';
        if (pathname === '/waitlist/confirmed' && current) {
          waitlistState = await waitlistStateFor(current);
        }
        const filePath = path.join(PUBLIC, PAGE_ROUTES[pathname]);
        const html = injectHtml(fs.readFileSync(filePath, 'utf8'), {
          csrf,
          user: current && current.user,
          waitlistState,
          billing: billingEnabled(),
        });
        return send(res, 200, html, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': csp(),
        });
      }

      if (method === 'GET' || method === 'HEAD') {
        if (billingEnabled() && (pathname === '/css/billing.css' || pathname === '/js/billing.js')) {
          const billingFile = path.join(BILLING_DIR, path.basename(pathname));
          if (fs.existsSync(billingFile)) {
            const ext = path.extname(billingFile);
            return send(res, 200, fs.readFileSync(billingFile), {
              'Content-Type': MIME[ext] || 'application/octet-stream',
              'Cache-Control': 'no-store',
            });
          }
        }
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

function ageConfirmed(body) {
  const value = body.age16 ?? body.ageConfirmed ?? body.age;
  return value === true || value === 'true' || value === 'on' || value === '1' || value === 1;
}

async function handleSignup(adapter, req, res, requireStateChange) {
  const body = await readBody(req);
  if (!(await requireStateChange(req, res, body))) return;
  if (!adapter.configured) {
    return sendJson(res, 503, { ok: false, error: 'not_configured', message: COPY.auth.notOpen });
  }
  if (!ageConfirmed(body)) {
    return sendJson(res, 400, { ok: false, code: 'age_required', message: "Confirm that you're 16 or older." });
  }
  const email = String(body.email || '').trim();
  const password = String(body.password || '');
  if (!email || !password) return sendJson(res, 400, { ok: false, error: 'invalid_input' });
  const intentWaitlist = String(body.intent || '') === 'waitlist';
  const result = await adapter.signUp({
    email,
    password,
    redirectTo: confirmRedirect(intentWaitlist),
  });
  if (!result.ok) return sendJson(res, result.code === 'rate_limited' ? 429 : 400, result);
  if (result.session) setSessionCookies(req, res, result.session);
  return sendJson(res, 200, {
    ok: true,
    needsConfirmation: result.needsConfirmation,
    user: result.session ? result.session.user : { email },
  });
}

async function handleApi(adapter, req, res, url, requireStateChange) {
  if (url.pathname.startsWith('/api/billing')) {
    return sendJson(res, 404, { error: 'not_found' });
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    req._parsedBody = body;
    if (!(await requireStateChange(req, res, body))) return;
  }

  if (!adapter.configured && url.pathname !== '/api/session') {
    return sendJson(res, 503, { error: 'not_configured', message: COPY.auth.notOpen });
  }

  if (url.pathname === '/api/auth/signin' && req.method === 'POST') {
    const body = req._parsedBody || {};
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
    const body = req._parsedBody || {};
    await adapter.forgotPassword({
      email: String(body.email || '').trim(),
      redirectTo: confirmRedirect(false),
    });
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname === '/api/auth/reset' && req.method === 'POST') {
    const body = req._parsedBody || {};
    const current = await currentUser(adapter, req, res);
    if (!current) return sendJson(res, 401, { ok: false, code: 'expired_link' });
    const result = await adapter.resetPassword({
      accessToken: current.accessToken,
      password: String(body.password || ''),
    });
    if (!result.ok) return sendJson(res, 400, result);
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname === '/api/auth/verify' && req.method === 'POST') {
    const body = req._parsedBody || {};
    const result = await adapter.verifyEmail({
      tokenHash: String(body.tokenHash || body.token_hash || ''),
      type: String(body.type || 'signup'),
    });
    if (!result.ok) return sendJson(res, 400, { ok: false, code: 'expired_link', message: 'This link is invalid or has expired.' });
    if (result.session) setSessionCookies(req, res, result.session);
    return sendJson(res, 200, { ok: true, user: result.session && result.session.user });
  }

  sendJson(res, 404, { error: 'not_found' });
}

async function handleWaitlist(adapter, req, res, extras) {
  const body = await readBody(req);
  if (!(await extras.requireStateChange(req, res, body))) return;
  if (!adapter.configured) {
    return sendJson(res, 503, { ok: false, code: 'not_open', message: COPY.auth.waitlistNotOpen });
  }
  const current = await currentUser(adapter, req, res);
  if (!current) return sendJson(res, 401, { error: 'signed_out' });
  if (body.email) {
    return sendJson(res, 400, { ok: false, code: 'no_email_field' });
  }

  const ipKey = `ip:${clientIp(req)}`;
  const userKey = `user:${current.user.id || current.user.email}`;
  if (extras.waitlistLimiter.tooMany(ipKey) || extras.waitlistLimiter.tooMany(userKey)) {
    return sendJson(res, 429, { ok: false, code: 'rate_limited', message: 'Too many waitlist requests. Please wait and try again.' });
  }
  extras.waitlistLimiter.hit(ipKey);
  extras.waitlistLimiter.hit(userKey);

  const product = String(body.product || body.p_product || PRODUCT);
  const remembered = extras.waitlistByUser.get(current.user.id);
  const result = await adapter.joinWaitlist(product, { accessToken: current.accessToken });
  if (!result.ok) {
    const status = result.code === 'not_open' ? 503 : 502;
    return sendJson(res, status, { ok: false, code: result.code, message: COPY.auth.waitlistNotOpen });
  }

  const already = Boolean(result.already || (remembered && remembered.onList));
  extras.waitlistByUser.set(current.user.id, {
    onList: true,
    already,
    status: already ? 'already_on_list' : 'added',
  });
  return sendJson(res, 200, {
    ok: true,
    already,
    status: already ? 'already_on_list' : 'added',
    onList: true,
  });
}

async function handleAccountDelete(adapter, req, res, requireStateChange) {
  const body = await readBody(req);
  if (!(await requireStateChange(req, res, body))) return;
  if (!adapter.configured) {
    return sendJson(res, 503, { ok: false, code: 'not_available', message: 'Account deletion is not available yet.' });
  }
  const current = await currentUser(adapter, req, res);
  if (!current) return sendJson(res, 401, { error: 'signed_out' });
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

function renderConfirmPage({ csrf, user, ok, message, nextHref, nextLabel }) {
  const filePath = path.join(PUBLIC, 'auth-confirm.html');
  let html = fs.readFileSync(filePath, 'utf8');
  html = injectHtml(html, { csrf, user, billing: false });
  if (ok) {
    html = html.replace('<div data-confirm-ok hidden>', '<div data-confirm-ok>');
    html = html.replace(/<div data-confirm-error hidden>[\s\S]*?<\/div>\s*<\/section>/, '</section>');
  } else {
    html = html.replace(/<div data-confirm-ok hidden>[\s\S]*?<\/div>\s*<div data-confirm-error hidden>/, '<div data-confirm-error>');
    html = html.replace(
      /data-confirm-error-copy>[^<]*/,
      `data-confirm-error-copy>${message || 'This link is invalid or has expired.'}`,
    );
  }
  if (nextHref) {
    html = html.replace('href="/waitlist/confirmed" data-confirm-next', `href="${nextHref}" data-confirm-next`);
  }
  if (nextLabel) {
    html = html.replace('<span>Continue</span>', `<span>${nextLabel}</span>`);
  }
  return html;
}

async function handleAuthConfirm(adapter, req, res, url, waitlistByUser) {
  const csrf = ensureCsrf(req, res);
  const tokenHash = String(url.searchParams.get('token_hash') || '').trim();
  const type = String(url.searchParams.get('type') || '').trim();
  const allowedTypes = new Set(['signup', 'recovery', 'email_change', 'email']);

  function fail(message) {
    const html = renderConfirmPage({
      csrf,
      user: null,
      ok: false,
      message: message || 'This link is invalid or has expired.',
    });
    return send(res, 400, html, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': csp(),
    });
  }

  if (!adapter.configured) return fail("Sign-in isn't open yet.");
  if (!tokenHash || !allowedTypes.has(type)) return fail('This link is invalid or has expired.');

  const result = await adapter.verifyEmail({ tokenHash, type });
  if (!result.ok || !result.session) return fail('This link is invalid or has expired.');

  setSessionCookies(req, res, result.session);

  if (type === 'recovery') {
    return redirect(res, '/reset-password');
  }

  const intentWaitlist = url.searchParams.get('intent') === 'waitlist';
  if (intentWaitlist && result.session.user && result.session.user.id) {
    const join = await adapter.joinWaitlist(PRODUCT, { accessToken: result.session.accessToken });
    if (join.ok) {
      waitlistByUser.set(result.session.user.id, {
        onList: true,
        already: Boolean(join.already),
        status: join.already ? 'already_on_list' : 'added',
      });
      return redirect(res, '/waitlist/confirmed?product=location-app');
    }
  }

  const html = renderConfirmPage({
    csrf,
    user: result.session.user,
    ok: true,
    nextHref: intentWaitlist ? '/waitlist' : '/account',
    nextLabel: intentWaitlist ? 'Join the waitlist' : 'Account',
  });
  return send(res, 200, html, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': csp(),
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    process.stdout.write(`location app front page on http://${HOST}:${PORT}\n`);
  });
}

module.exports = { createServer, adapterFromEnv, COPY, billingEnabled };
