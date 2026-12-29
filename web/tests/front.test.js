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

function cookieHeader(res) {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return raw.map((part) => part.split(';')[0]).join('; ');
}

function csrfFrom(html) {
  const match = String(html).match(/name="csrf-token" content="([^"]+)"/);
  return match ? match[1] : '';
}

async function bootSession(port, pathName = '/') {
  const res = await fetch(`http://127.0.0.1:${port}${pathName}`);
  const html = await res.text();
  return {
    res,
    html,
    cookie: cookieHeader(res),
    csrf: csrfFrom(html),
    origin: `http://127.0.0.1:${port}`,
  };
}

function secureHeaders(session, extra = {}) {
  return {
    'Content-Type': 'application/json',
    Origin: session.origin,
    Cookie: extra.Cookie || session.cookie,
    'X-CSRF-Token': extra.csrf === undefined ? session.csrf : extra.csrf,
    ...extra.headers,
  };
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

  for (const route of ['/', '/signin', '/signup', '/privacy', '/terms', '/contact', '/forgot-password']) {
    it(`GET ${route} renders`, async () => {
      const res = await fetch(`http://127.0.0.1:${port}${route}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /location app/i);
      assert.doesNotMatch(html, /GeoTeleport/i);
      assert.doesNotMatch(html, /\[PLACEHOLDER\]|\[CONFIRM\]/);
      assert.doesNotMatch(html, /\$\d/);
      assert.match(html, /name="csrf-token"/);
      assert.match(html, /data-menu-button/);
      assert.match(html, /aria-controls="site-menu"/);
    });
  }

  it('home page uses waitlist CTA, short hero, FAQ, and legal footer links', async () => {
    const html = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    assert.match(html, /Join the waitlist/);
    assert.match(html, /\/signup\?product=location-app&(?:amp;)?intent=waitlist/);
    assert.match(html, /Set a test location from your Mac\./);
    assert.match(html, /A Mac app for developers and QA teams: you'll be able to set or reset a test location on an iPhone, iPad or Simulator\./);
    assert.match(html, /You'll set a simulated test location on a connected iPhone, iPad or Simulator/);
    assert.match(html, /It will find connected devices and Simulators/);
    assert.match(html, /Will find paired iPhones and iPads and available Simulators from your Mac\./);
    assert.match(html, /The location app will save favourite places and recent locations, and will be able to export GPX waypoints\./);
    assert.match(html, /Not yet\. You can join the waitlist now\./);
    assert.match(html, /Simulated location · testing/);
    assert.match(html, /Sample session/);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/terms"/);
    assert.match(html, /href="\/contact"/);
    assert.doesNotMatch(html, /we'll email you/i);
    assert.doesNotMatch(html, /Upgrade|Plan: Free|Plan: Pro|pricing/i);
    assert.doesNotMatch(html, /Session passes/);
    assert.doesNotMatch(html, /Saved places stay on your Mac|Where is my data stored/);
    assert.doesNotMatch(html, /GeoTeleport|somewhere new/i);
  });

  it('GET / and static routes never return GeoTeleport', async () => {
    const routes = [
      '/',
      '/signin',
      '/signup',
      '/privacy',
      '/terms',
      '/contact',
      '/css/site.css',
      '/css/shared.css',
      '/js/header.js',
      '/js/pages.js',
      '/js/auth.js',
      '/copy.json',
      '/index.html',
      '/js/landing.js',
      '/dashboard.html',
    ];
    for (const route of routes) {
      const res = await fetch(`http://127.0.0.1:${port}${route}`);
      const text = await res.text();
      assert.doesNotMatch(text, /GeoTeleport/i, route);
      assert.doesNotMatch(text, /somewhere new/i, route);
    }
  });

  it('guest headers show Sign in and Create account, never Sign out', async () => {
    for (const route of ['/', '/privacy', '/terms', '/contact', '/signin', '/signup']) {
      const html = await fetch(`http://127.0.0.1:${port}${route}`).then((r) => r.text());
      const header = html.split('</header>')[0];
      assert.match(header, /Sign in/);
      assert.match(header, /Create account/);
      const guest = header.split('data-auth-user')[0];
      assert.doesNotMatch(guest, /Sign out/);
    }
  });

  it('sign-up requires the 16+ checkbox and posts to this server', async () => {
    const html = await fetch(`http://127.0.0.1:${port}/signup`).then((r) => r.text());
    assert.match(html, /I'm 16 or older/);
    assert.match(html, /action="\/signup"/);
    assert.match(html, /Sign-up is 16\+/);
    assert.match(html, /href="\/terms"/);
    assert.match(html, /href="\/privacy"/);
    const js = await fetch(`http://127.0.0.1:${port}/js/auth.js`).then((r) => r.text());
    assert.match(js, /\/signup/);
    assert.doesNotMatch(js, /supabase\.co|\/auth\/v1\/signup/);
  });

  it('privacy and terms say they are being finalised', async () => {
    const privacy = await fetch(`http://127.0.0.1:${port}/privacy`).then((r) => r.text());
    const terms = await fetch(`http://127.0.0.1:${port}/terms`).then((r) => r.text());
    assert.match(privacy, /being finalised/);
    assert.match(terms, /being finalised/);
  });

  it('redirects guests away from account, waitlist, and confirmed pages', async () => {
    for (const route of ['/account', '/waitlist', '/waitlist/confirmed?state=already']) {
      const res = await fetch(`http://127.0.0.1:${port}${route}`, { redirect: 'manual' });
      assert.equal(res.status, 302);
      assert.match(res.headers.get('location'), /^\/signin/);
    }
  });

  it('GET /app sends guests home', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/app`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    const nested = await fetch(`http://127.0.0.1:${port}/app/settings`, { redirect: 'manual' });
    assert.equal(nested.status, 302);
    assert.equal(nested.headers.get('location'), '/');
  });

  it('keeps the header and page within the viewport at 360, 390, 768 and 1440', async () => {
    const { spawn } = require('node:child_process');
    const chrome = ['google-chrome', 'google-chrome-stable', 'chromium'].find((bin) => {
      try { require('node:fs').accessSync(`/usr/bin/${bin}`); return true; } catch { return false; }
    }) || 'google-chrome';
    const portDebug = 9223;
    const child = spawn(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      `--remote-debugging-port=${portDebug}`,
      '--user-data-dir=/tmp/chrome-layout-test',
      'about:blank',
    ], { stdio: 'ignore' });
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    try {
      let version;
      for (let i = 0; i < 30; i += 1) {
        try {
          version = await fetch(`http://127.0.0.1:${portDebug}/json/version`).then((r) => r.json());
          break;
        } catch {
          await wait(100);
        }
      }
      assert.ok(version && version.webSocketDebuggerUrl, 'Chrome debugging port did not start');
      const pages = await fetch(`http://127.0.0.1:${portDebug}/json/list`).then((r) => r.json());
      const target = pages.find((page) => page.type === 'page') || pages[0];
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve);
        ws.addEventListener('error', reject);
      });
      let nextId = 0;
      const pending = new Map();
      ws.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && pending.has(msg.id)) {
          pending.get(msg.id)(msg);
          pending.delete(msg.id);
        }
      });
      const send = (method, params = {}) => new Promise((resolve) => {
        const id = ++nextId;
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
      await send('Page.enable');
      await send('Runtime.enable');
      for (const width of [360, 390, 768, 1440]) {
        await send('Emulation.setDeviceMetricsOverride', {
          width,
          height: width === 1440 ? 900 : 844,
          deviceScaleFactor: 1,
          mobile: width < 800,
        });
        await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
        await wait(400);
        const result = await send('Runtime.evaluate', {
          expression: `({
            page: document.documentElement.scrollWidth,
            header: document.querySelector('.site-header').scrollWidth,
            client: document.documentElement.clientWidth
          })`,
          returnByValue: true,
        });
        const metrics = result.result.result.value;
        assert.ok(metrics.page <= metrics.client, `page scrollWidth ${metrics.page} > ${metrics.client} at ${width}`);
        if (width === 390) {
          assert.ok(metrics.header <= 390, `header scrollWidth ${metrics.header} > 390`);
        }
      }
      ws.close();
    } finally {
      child.kill('SIGKILL');
    }
  });

  it('does not serve billing files or billing APIs when billing is off', async () => {
    const billingCss = await fetch(`http://127.0.0.1:${port}/css/billing.css`);
    const billingJs = await fetch(`http://127.0.0.1:${port}/js/billing.js`);
    const status = await fetch(`http://127.0.0.1:${port}/api/billing/status`);
    const checkout = await fetch(`http://127.0.0.1:${port}/api/billing/checkout`, { method: 'POST' });
    assert.equal(billingCss.status, 404);
    assert.equal(billingJs.status, 404);
    assert.equal(status.status, 404);
    assert.equal(checkout.status, 404);
    const home = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
    const pagesJs = await fetch(`http://127.0.0.1:${port}/js/pages.js`).then((r) => r.text());
    const siteCss = await fetch(`http://127.0.0.1:${port}/css/site.css`).then((r) => r.text());
    for (const text of [home, pagesJs, siteCss]) {
      assert.doesNotMatch(text, /Upgrade Pro|Plan: Free|Plan: Pro|\/api\/billing/);
    }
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

  it('verifies email with POST token_hash', async () => {
    let verifyBody;
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async (url, options) => {
        assert.match(String(url), /\/auth\/v1\/verify$/);
        assert.equal(options.method, 'POST');
        verifyBody = JSON.parse(options.body);
        return jsonResponse(200, {
          access_token: 'access-v',
          refresh_token: 'refresh-v',
          expires_in: 3600,
          user: { id: 'user-v', email: 'qa@example.com' },
        });
      },
    });
    const result = await adapter.verifyEmail({ tokenHash: 'hash-1', type: 'signup' });
    assert.equal(result.ok, true);
    assert.deepEqual(verifyBody, { token_hash: 'hash-1', type: 'signup' });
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
});

describe('waitlist, signup, confirm, and account routes', () => {
  let server;
  let port;
  let rpcCalls;
  let signupCalls;
  let deleteCalls;
  let verifyCalls;
  let users;

  before(async () => {
    rpcCalls = [];
    signupCalls = [];
    deleteCalls = [];
    verifyCalls = [];
    users = {
      'access-1': { id: 'user-1', email: 'one@example.com' },
      'access-2': { id: 'user-2', email: 'two@example.com' },
    };
    const adapter = createAuthAdapter({
      supabaseUrl: 'https://example.supabase.co',
      anonKey: 'anon-test-key',
      fetchImpl: async (url, options) => {
        const href = String(url);
        if (href.includes('/auth/v1/user') && (!options || options.method === 'GET' || !options.method)) {
          const token = String(options.headers.Authorization || '').replace('Bearer ', '');
          const user = users[token];
          return user ? jsonResponse(200, user) : jsonResponse(401, { error: 'invalid' });
        }
        if (href.includes('/auth/v1/signup')) {
          signupCalls.push(JSON.parse(options.body));
          return jsonResponse(200, {
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expires_in: 3600,
            user: { id: 'user-1', email: 'one@example.com', identities: [{ id: 'id-1' }] },
          });
        }
        if (href.includes('/auth/v1/token?grant_type=password')) {
          const body = JSON.parse(options.body);
          if (body.email === 'two@example.com') {
            return jsonResponse(200, {
              access_token: 'access-2',
              refresh_token: 'refresh-2',
              expires_in: 3600,
              user: users['access-2'],
            });
          }
          return jsonResponse(200, {
            access_token: 'access-1',
            refresh_token: 'refresh-1',
            expires_in: 3600,
            user: users['access-1'],
          });
        }
        if (href.includes('/auth/v1/verify')) {
          verifyCalls.push(JSON.parse(options.body));
          const body = JSON.parse(options.body);
          if (body.token_hash === 'good-signup') {
            return jsonResponse(200, {
              access_token: 'access-1',
              refresh_token: 'refresh-1',
              expires_in: 3600,
              user: users['access-1'],
            });
          }
          if (body.token_hash === 'good-recovery') {
            return jsonResponse(200, {
              access_token: 'access-1',
              refresh_token: 'refresh-1',
              expires_in: 3600,
              user: users['access-1'],
            });
          }
          return jsonResponse(400, { error: 'invalid' });
        }
        if (href.includes('/auth/v1/user') && options.method === 'PUT') {
          return jsonResponse(200, users['access-1']);
        }
        if (href.includes('/rest/v1/rpc/join_waitlist')) {
          rpcCalls.push(JSON.parse(options.body));
          const token = String(options.headers.Authorization || '').replace('Bearer ', '');
          const count = rpcCalls.filter((call) => call.token === token).length;
          rpcCalls[rpcCalls.length - 1].token = token;
          return jsonResponse(200, { status: count > 1 ? 'already_on_list' : 'added' });
        }
        if (href.includes('/rest/v1/rpc/waitlist_status') || href.includes('/rest/v1/waitlist')) {
          return jsonResponse(404, { code: 'PGRST202' });
        }
        if (href.includes('/functions/v1/delete-account')) {
          deleteCalls.push(href);
          return jsonResponse(200, { ok: true });
        }
        if (href.includes('/auth/v1/logout')) {
          return jsonResponse(200, {});
        }
        return jsonResponse(401, { error: 'invalid' });
      },
    });
    server = createServer({ adapter });
    port = await listen(server);
  });

  after(() => server.close());

  it('rejects POST /signup without the age checkbox and never calls Supabase', async () => {
    const session = await bootSession(port, '/signup');
    const before = signupCalls.length;
    const res = await fetch(`http://127.0.0.1:${port}/signup`, {
      method: 'POST',
      headers: secureHeaders(session),
      body: JSON.stringify({ email: 'one@example.com', password: 'correct-horse1', intent: 'waitlist' }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.code, 'age_required');
    assert.equal(signupCalls.length, before);
  });

  it('POST /signup with age, Origin, and CSRF reaches Supabase', async () => {
    const session = await bootSession(port, '/signup');
    const res = await fetch(`http://127.0.0.1:${port}/signup`, {
      method: 'POST',
      headers: secureHeaders(session),
      body: JSON.stringify({
        email: 'one@example.com',
        password: 'correct-horse1',
        age16: true,
        intent: 'waitlist',
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(signupCalls.length > 0, true);
  });

  it('cross-origin POST /account/delete is 403 and never reaches the backend', async () => {
    const session = await bootSession(port, '/signin');
    const before = deleteCalls.length;
    const res = await fetch(`http://127.0.0.1:${port}/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
        Cookie: `${session.cookie}; la_at=access-1`,
        'X-CSRF-Token': session.csrf,
      },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(res.status, 403);
    assert.equal(deleteCalls.length, before);
  });

  it('missing CSRF on POST /account/delete is 403 and never reaches the backend', async () => {
    const session = await bootSession(port, '/signin');
    const before = deleteCalls.length;
    const res = await fetch(`http://127.0.0.1:${port}/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: session.origin,
        Cookie: `${session.cookie}; la_at=access-1`,
      },
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(res.status, 403);
    assert.equal(deleteCalls.length, before);
  });

  it('wrong CSRF on POST /account/delete is 403 and never reaches the backend', async () => {
    const session = await bootSession(port, '/signin');
    const before = deleteCalls.length;
    const res = await fetch(`http://127.0.0.1:${port}/account/delete`, {
      method: 'POST',
      headers: secureHeaders(session, {
        Cookie: `${session.cookie}; la_at=access-1`,
        csrf: '0'.repeat(64),
      }),
      body: JSON.stringify({ confirm: 'DELETE' }),
    });
    assert.equal(res.status, 403);
    assert.equal(deleteCalls.length, before);
  });

  it('a valid POST /account/delete reaches the mocked backend', async () => {
    const session = await bootSession(port, '/signin');
    const before = deleteCalls.length;
    const res = await fetch(`http://127.0.0.1:${port}/account/delete`, {
      method: 'POST',
      headers: secureHeaders(session, { Cookie: `${session.cookie}; la_at=access-1` }),
      body: JSON.stringify({ confirm: ' DELETE ' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(deleteCalls.length, before + 1);
  });

  it('POST /waitlist calls join_waitlist as the signed-in user', async () => {
    const session = await bootSession(port, '/signin');
    const res = await fetch(`http://127.0.0.1:${port}/waitlist`, {
      method: 'POST',
      headers: secureHeaders(session, { Cookie: `${session.cookie}; la_at=access-1` }),
      body: JSON.stringify({ product: 'location-app' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.already, false);
    assert.equal(data.status, 'added');
    assert.deepEqual(rpcCalls[0].p_product, 'location-app');
    const setCookie = String(res.headers.getSetCookie ? res.headers.getSetCookie() : res.headers.get('set-cookie') || '');
    assert.doesNotMatch(setCookie, /la_wl=/);
  });

  it('a duplicate join returns the same shape with already:true', async () => {
    const session = await bootSession(port, '/signin');
    const res = await fetch(`http://127.0.0.1:${port}/waitlist`, {
      method: 'POST',
      headers: secureHeaders(session, { Cookie: `${session.cookie}; la_at=access-1` }),
      body: JSON.stringify({ product: 'location-app' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.already, true);
    assert.equal(data.status, 'already_on_list');
    assert.equal(data.onList, true);
  });

  it('a second account never inherits already-on-the-list from the first', async () => {
    const session = await bootSession(port, '/signin');
    const first = await fetch(`http://127.0.0.1:${port}/api/waitlist`, {
      headers: { Cookie: `${session.cookie}; la_at=access-1` },
    }).then((r) => r.json());
    assert.equal(first.onList, true);

    const secondJoin = await fetch(`http://127.0.0.1:${port}/waitlist`, {
      method: 'POST',
      headers: secureHeaders(session, { Cookie: `${session.cookie}; la_at=access-2; la_wl=location-app` }),
      body: JSON.stringify({ product: 'location-app' }),
    });
    assert.equal(secondJoin.status, 200);
    const joined = await secondJoin.json();
    assert.equal(joined.already, false);
    assert.equal(joined.status, 'added');

    const confirmed = await fetch(`http://127.0.0.1:${port}/waitlist/confirmed?state=already`, {
      headers: { Cookie: `${session.cookie}; la_at=access-2; la_wl=location-app` },
    });
    assert.equal(confirmed.status, 200);
    const html = await confirmed.text();
    assert.match(html, /data-server-state="new"/);
    assert.doesNotMatch(html, /data-server-state="already"/);
  });

  it('confirmed page ignores ?state= and uses the server state', async () => {
    const session = await bootSession(port, '/signin');
    const res = await fetch(`http://127.0.0.1:${port}/waitlist/confirmed?state=new`, {
      headers: { Cookie: `${session.cookie}; la_at=access-1` },
    });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /data-server-state="already"/);
    assert.match(html, /You're on the list for the location app\./);
    assert.doesNotMatch(html, /we'll email you/i);
  });

  it('sign-in does not join the waitlist by itself', async () => {
    const session = await bootSession(port, '/signin');
    const before = rpcCalls.length;
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/signin`, {
      method: 'POST',
      headers: secureHeaders(session),
      body: JSON.stringify({ email: 'two@example.com', password: 'correct-horse1' }),
    });
    assert.equal(res.status, 200);
    assert.equal(rpcCalls.length, before);
    const joinPage = await fetch(`http://127.0.0.1:${port}/waitlist`, {
      headers: { Cookie: `${session.cookie}; la_at=access-2` },
    });
    const html = await joinPage.text();
    assert.match(html, /Join the waitlist/);
    assert.match(html, /data-join-waitlist/);
  });

  it('rate-limits POST /waitlist after 5 tries', async () => {
    const isolated = createServer({
      adapter: createAuthAdapter({
        supabaseUrl: 'https://example.supabase.co',
        anonKey: 'anon-test-key',
        fetchImpl: async (url, options) => {
          if (String(url).includes('/auth/v1/user')) {
            return jsonResponse(200, { id: 'user-rate', email: 'rate@example.com' });
          }
          if (String(url).includes('/rest/v1/rpc/join_waitlist')) {
            return jsonResponse(200, { status: 'added' });
          }
          if (String(url).includes('/rest/v1/rpc/waitlist_status') || String(url).includes('/rest/v1/waitlist')) {
            return jsonResponse(404, { code: 'PGRST202' });
          }
          return jsonResponse(401, { error: 'invalid' });
        },
      }),
    });
    const ratePort = await listen(isolated);
    try {
      const session = await bootSession(ratePort, '/signin');
      let last;
      for (let i = 0; i < 6; i += 1) {
        last = await fetch(`http://127.0.0.1:${ratePort}/waitlist`, {
          method: 'POST',
          headers: secureHeaders(session, { Cookie: `${session.cookie}; la_at=access-rate` }),
          body: JSON.stringify({ product: 'location-app' }),
        });
      }
      assert.equal(last.status, 429);
      const data = await last.json();
      assert.match(data.message, /Too many waitlist requests/);
    } finally {
      isolated.close();
    }
  });

  it('/auth/confirm shows success only after Supabase verify succeeds', async () => {
    const bad = await fetch(`http://127.0.0.1:${port}/auth/confirm?token_hash=bad&type=signup`);
    assert.equal(bad.status, 400);
    const badHtml = await bad.text();
    assert.match(badHtml, /This link did not work|invalid or has expired/);
    assert.doesNotMatch(badHtml, /data-confirm-ok/);
    assert.doesNotMatch(badHtml, /Email confirmed/);

    const good = await fetch(`http://127.0.0.1:${port}/auth/confirm?token_hash=good-signup&type=signup`);
    assert.equal(good.status, 200);
    const goodHtml = await good.text();
    assert.match(goodHtml, /Email confirmed/);
    assert.equal(verifyCalls.some((call) => call.token_hash === 'good-signup' && call.type === 'signup'), true);
  });

  it('recovery confirm sets a session so reset works with no prior login', async () => {
    const confirm = await fetch(`http://127.0.0.1:${port}/auth/confirm?token_hash=good-recovery&type=recovery`, {
      redirect: 'manual',
    });
    assert.equal(confirm.status, 302);
    assert.equal(confirm.headers.get('location'), '/reset-password');
    const cookies = cookieHeader(confirm);
    assert.match(cookies, /la_at=/);

    const resetPage = await fetch(`http://127.0.0.1:${port}/reset-password`, {
      headers: { Cookie: cookies },
    });
    const resetHtml = await resetPage.text();
    const resetCookies = [cookies, cookieHeader(resetPage)].filter(Boolean).join('; ');
    const reset = await fetch(`http://127.0.0.1:${port}/api/auth/reset`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${port}`,
        Cookie: resetCookies,
        'X-CSRF-Token': csrfFrom(resetHtml),
      },
      body: JSON.stringify({ password: 'new-password1' }),
    });
    assert.equal(reset.status, 200);
  });

  it('redirects signed-in /app visitors to waitlist confirmed', async () => {
    const session = await bootSession(port, '/signin');
    const res = await fetch(`http://127.0.0.1:${port}/app`, {
      redirect: 'manual',
      headers: { Cookie: `${session.cookie}; la_at=access-1` },
    });
    assert.equal(res.status, 302);
    assert.match(res.headers.get('location'), /^\/waitlist\/confirmed/);
  });
});
