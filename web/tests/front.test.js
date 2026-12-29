'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createAuthAdapter } = require('../lib/auth-adapter');
const { createServer } = require('../server');

function jsonResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] || headers[name.toLowerCase()] || null },
    async text() { return body == null ? '' : JSON.stringify(body); },
  };
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

describe('pages render', () => {
  let server;
  let port;

  before(async () => {
    server = createServer({
      adapter: createAuthAdapter({ supabaseUrl: '', anonKey: '' }),
    });
    port = await listen(server);
  });

  after(() => server.close());

  for (const route of ['/', '/signin', '/signup', '/privacy', '/terms', '/forgot-password', '/waitlist/confirmed', '/account']) {
    it(`GET ${route} renders`, async () => {
      const res = await fetch(`http://127.0.0.1:${port}${route}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /location app/i);
      assert.doesNotMatch(html, /GeoTeleport/i);
      assert.doesNotMatch(html, /\[PLACEHOLDER\]|\[CONFIRM\]/);
      assert.doesNotMatch(html, /\$\d/);
    });
  }

  it('home page uses waitlist CTA query and final hero copy', async () => {
    const html = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    assert.match(html, /Join the waitlist/);
    assert.match(html, /\/signup\?product=location-app&(?:amp;)?intent=waitlist/);
    assert.match(html, /Set a test location on your iPhone, iPad or Simulator from your Mac/);
    assert.doesNotMatch(html, /href="\/privacy"/);
    assert.doesNotMatch(html, /href="\/terms"/);
  });

  it('sign-in header offers Create account instead of Sign in', async () => {
    const html = await fetch(`http://127.0.0.1:${port}/signin`).then((r) => r.text());
    const header = html.split('</header>')[0];
    assert.match(header, /Create account/);
    assert.doesNotMatch(header, />Sign in</);
  });

  it('privacy and terms say they are being finalised', async () => {
    const privacy = await fetch(`http://127.0.0.1:${port}/privacy`).then((r) => r.text());
    const terms = await fetch(`http://127.0.0.1:${port}/terms`).then((r) => r.text());
    assert.match(privacy, /being finalised/);
    assert.match(terms, /being finalised/);
  });

  it('POST /waitlist requires a session and does not take an email field', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product: 'location-app' }),
    });
    assert.equal(res.status, 503);
  });
});

describe('auth adapter with mocked Supabase', () => {
  it('signs in and reads the user', async () => {
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async (url) => {
        if (String(url).includes('/auth/v1/token?grant_type=password')) {
          return jsonResponse(200, {
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expires_in: 3600,
            user: { id: 'user-1', email: 'qa@example.com' },
          });
        }
        if (String(url).includes('/auth/v1/user')) {
          return jsonResponse(200, { id: 'user-1', email: 'qa@example.com' });
        }
        return jsonResponse(404, { error: 'missing' });
      },
    });

    const result = await adapter.signIn({ email: 'qa@example.com', password: 'correct-horse' });
    assert.equal(result.ok, true);
    const user = await adapter.getUser('access-1');
    assert.deepEqual(user, { email: 'qa@example.com', id: 'user-1' });
  });

  it('returns a generic failure for bad credentials', async () => {
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async () => jsonResponse(400, { error: 'invalid_grant' }),
    });
    const result = await adapter.signIn({ email: 'qa@example.com', password: 'nope' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'invalid_credentials');
  });

  it('joins the waitlist through join_waitlist(p_product)', async () => {
    let rpcBody;
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async (url, options) => {
        assert.match(String(url), /\/rest\/v1\/rpc\/join_waitlist$/);
        rpcBody = JSON.parse(options.body);
        assert.equal(options.headers.Authorization, 'Bearer access-1');
        return jsonResponse(200, { status: 'added' });
      },
    });
    const result = await adapter.joinWaitlist('location-app', { accessToken: 'access-1' });
    assert.equal(result.ok, true);
    assert.equal(result.status, 'added');
    assert.deepEqual(rpcBody, { p_product: 'location-app' });
    assert.equal(rpcBody.p_email, undefined);
  });

  it('reports waitlist not open when the RPC is missing', async () => {
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async () => jsonResponse(404, { code: 'PGRST202' }),
    });
    const result = await adapter.joinWaitlist('location-app', { accessToken: 'access-1' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'not_open');
  });

  it('reports account deletion unavailable when the back end is missing', async () => {
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async () => jsonResponse(404, { error: 'missing' }),
    });
    const result = await adapter.deleteAccount({ accessToken: 'access-1' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'not_available');
  });
});

describe('waitlist and account routes', () => {
  let server;
  let port;
  let rpcCalls;

  before(async () => {
    rpcCalls = [];
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async (url, options) => {
        if (String(url).includes('/auth/v1/user')) {
          return jsonResponse(200, { id: 'user-1', email: 'qa@example.com' });
        }
        if (String(url).includes('/rest/v1/rpc/join_waitlist')) {
          rpcCalls.push(JSON.parse(options.body));
          return jsonResponse(200, { status: rpcCalls.length > 1 ? 'already_on_list' : 'added' });
        }
        if (String(url).includes('/functions/v1/delete-account')) {
          return jsonResponse(404, { error: 'missing' });
        }
        return jsonResponse(401, { error: 'invalid' });
      },
    });
    server = createServer({ adapter });
    port = await listen(server);
  });

  after(() => server.close());

  it('redirects signed-out /app visitors to sign-in', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/app`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.match(res.headers.get('location'), /^\/signin/);
  });

  it('POST /waitlist calls join_waitlist as the signed-in user', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/waitlist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'la_at=access-1',
      },
      body: JSON.stringify({ product: 'location-app' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.deepEqual(rpcCalls[0], { p_product: 'location-app' });
  });

  it('POST /account/delete shows an honest error when the back end is missing', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'la_at=access-1',
      },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(res.status, 503);
    const data = await res.json();
    assert.equal(data.ok, false);
    assert.match(data.message, /not available yet/);
  });
});
