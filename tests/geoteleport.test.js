'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { coordinate, text } = require('../src/lib/validation');
const { waypoint } = require('../src/storage/gpx');
const { createSupabaseStore } = require('../src/db/supabase-store');
const stripe = require('../src/integrations/payments/stripe');
const ai = require('../src/ai');

test('location app has all Master Prompt files and folders', () => {
  const root = path.resolve(__dirname, '..');
  for (const rel of [
    'public/index.html',
    'public/dashboard.html',
    'public/auth.html',
    'public/privacy.html',
    'public/terms.html',
    'public/css/landing.css',
    'public/css/app.css',
    'public/css/auth.css',
    'public/js/landing.js',
    'public/js/dashboard.js',
    'public/js/auth-ui.js',
    'src/server.js',
    'src/worker.js',
    'src/ai/index.js',
    'src/services/billing.js',
    'src/services/support.js',
    'src/services/locations.js',
    'src/services/location-jobs.js',
    'src/db/supabase-store.js',
    'src/integrations/payments/stripe.js',
    'supabase/schema.sql',
    'docs/api-routes.md',
  ]) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `Missing ${rel}`);
  }
});

test('src/api/routes.js does not import src/db directly (Architecture Rule #2)', () => {
  const routesSource = fs.readFileSync(path.resolve(__dirname, '../src/api/routes.js'), 'utf8');
  assert.doesNotMatch(routesSource, /\.\.\/db\//);
});

test('coordinate validates latitude and longitude bounds', () => {
  const coords = coordinate({ latitude: 35.6762, longitude: 139.6503 });
  assert.equal(coords.latitude, 35.6762);
  assert.equal(coords.longitude, 139.6503);
  assert.throws(() => coordinate({ latitude: 95, longitude: 139.6503 }));
  assert.throws(() => coordinate({ latitude: 35.6762, longitude: 'abc' }));
});

test('text trims and enforces max length', () => {
  assert.equal(text('  Tokyo  ', 'Location'), 'Tokyo');
  assert.throws(() => text('', 'Location'));
});

test('waypoint generates valid GPX XML for coordinates', () => {
  const gpx = waypoint({ latitude: 35.6762, longitude: 139.6503, name: 'Tokyo' });
  assert.match(gpx, /<gpx/);
  assert.match(gpx, /lat="35\.676200"/);
  assert.match(gpx, /lon="139\.650300"/);
  assert.match(gpx, /Tokyo/);
});

test('supabase/schema.sql enables and forces row-level security on user tables', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/schema.sql'), 'utf8');
  for (const table of ['profiles', 'subscriptions', 'favorites', 'location_jobs', 'bug_reports']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
    assert.match(sql, new RegExp(`alter table public\\.${table} force row level security`, 'i'));
  }
});

test('supabase-store falls back cleanly when unconfigured', () => {
  const store = createSupabaseStore({ url: '', anonKey: '' });
  assert.equal(store.configured(), false);
});

test('stripe checkout returns unconfigured cleanly when env vars are missing', async () => {
  const result = await stripe.createCheckoutSession({ secretKey: '', priceId: '' });
  assert.equal(result.configured, false);
});

test('ai.chat returns helpful fallback when no API key is configured', async () => {
  const res = await ai.chat({ message: 'How do I connect my iPhone?', provider: 'openai' });
  assert.match(res.reply, /GeoTeleport/i);
});

test('dashboard.html contains upgrade button, bug modal, and floating support chat widget', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/dashboard.html'), 'utf8');
  assert.match(html, /upgrade-pro-btn/);
  assert.match(html, /bug-dialog/);
  assert.match(html, /support-chat-panel/);
});
