'use strict';

const crypto = require('node:crypto');

const CSRF_COOKIE = 'la_csrf';
const WAITLIST_COOKIE = 'la_wl';
const WINDOW_MS = 15 * 60 * 1000;
const WAITLIST_LIMIT = 5;

function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx < 1) return;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  });
  return out;
}

function isLocalHostname(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

function originFromUrl(value) {
  try {
    return new URL(value).origin;
  } catch {
    return '';
  }
}

function requestOrigin(req) {
  const origin = String(req.headers.origin || '').trim();
  if (origin) return originFromUrl(origin) || origin;
  const referer = String(req.headers.referer || req.headers.referrer || '').trim();
  if (!referer) return '';
  return originFromUrl(referer);
}

function allowedOrigins(req) {
  const allowed = new Set();
  const base = String(process.env.APP_BASE_URL || '').trim();
  if (base) {
    const origin = originFromUrl(base);
    if (origin) allowed.add(origin);
  }
  const host = String(req.headers.host || '').trim();
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }
  const isDev = String(process.env.NODE_ENV || '') !== 'production';
  if (isDev || !base) {
    const port = host.includes(':') ? host.slice(host.lastIndexOf(':')) : '';
    for (const name of ['localhost', '127.0.0.1']) {
      allowed.add(`http://${name}${port}`);
      allowed.add(`https://${name}${port}`);
      allowed.add(`http://${name}`);
      allowed.add(`https://${name}`);
    }
  }
  return allowed;
}

function originAllowed(req) {
  const origin = requestOrigin(req);
  if (!origin) return false;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (isLocalHostname(parsed.hostname) && String(process.env.NODE_ENV || '') !== 'production') {
    return true;
  }
  return allowedOrigins(req).has(parsed.origin);
}

function csrfCookieFlags(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '');
  const secure = proto === 'https' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Strict${secure}`;
}

function sessionCookieFlags(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '');
  const secure = proto === 'https' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

function readCsrfFromRequest(req, body) {
  const header = String(req.headers['x-csrf-token'] || '').trim();
  if (header) return header;
  if (body && typeof body === 'object') {
    return String(body.csrf || body.csrfToken || '').trim();
  }
  return '';
}

function csrfMatches(req, body) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = String(cookies[CSRF_COOKIE] || '');
  const sent = readCsrfFromRequest(req, body);
  return Boolean(cookieToken && sent && safeEqual(cookieToken, sent));
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (forwarded) return forwarded;
  return String((req.socket && req.socket.remoteAddress) || 'unknown');
}

function createRateLimiter({ limit = WAITLIST_LIMIT, windowMs = WINDOW_MS } = {}) {
  const hits = new Map();

  function prune(key, now) {
    const next = (hits.get(key) || []).filter((stamp) => now - stamp < windowMs);
    hits.set(key, next);
    return next;
  }

  function tooMany(key) {
    const now = Date.now();
    return prune(key, now).length >= limit;
  }

  function hit(key) {
    const now = Date.now();
    const next = prune(key, now);
    next.push(now);
    hits.set(key, next);
  }

  return { tooMany, hit };
}

module.exports = {
  CSRF_COOKIE,
  WAITLIST_COOKIE,
  WAITLIST_LIMIT,
  WINDOW_MS,
  randomToken,
  safeEqual,
  parseCookies,
  requestOrigin,
  originAllowed,
  csrfCookieFlags,
  sessionCookieFlags,
  readCsrfFromRequest,
  csrfMatches,
  clientIp,
  createRateLimiter,
};
