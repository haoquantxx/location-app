'use strict';

/**
 * Thin HTTP API routes for GeoTeleport (src/api/routes.js).
 * Architecture Rule #2: Calls src/services/* only — never imports src/db/ directly.
 */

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
  if (req.method === 'GET' && pathname === '/api/billing/status') {
    return sendJson(res, 200, await billing.getBillingStatus(user));
  }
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
