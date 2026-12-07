const crypto = require('node:crypto');

function sendJson(res, status, value, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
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
      }
      catch { reject(Object.assign(new Error('Request must contain valid JSON.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => part.trim().split(/=(.*)/s)).filter(pair => pair[0]).map(([key, value = '']) => [key, decodeURIComponent(value)]));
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
