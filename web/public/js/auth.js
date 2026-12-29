(function () {
  const listeners = new Set();

  async function api(path, options) {
    const response = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      ...options,
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    return { response, data };
  }

  async function getUser() {
    const { data } = await api('/api/session');
    return data && data.user ? data.user : null;
  }

  async function signUp({ email, password }) {
    const { response, data } = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 503) return { ok: false, code: 'not_configured' };
    if (!response.ok) return { ok: false, code: (data && data.code) || 'signup_failed' };
    const user = await getUser();
    listeners.forEach((cb) => cb(user));
    return { ok: true, ...data };
  }

  async function signIn({ email, password }) {
    const { response, data } = await api('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 503) return { ok: false, code: 'not_configured' };
    if (!response.ok) return { ok: false, code: (data && data.code) || 'invalid_credentials' };
    const user = data.user || await getUser();
    listeners.forEach((cb) => cb(user));
    return { ok: true, user };
  }

  async function signOut() {
    await api('/api/auth/signout', { method: 'POST', body: '{}' });
    listeners.forEach((cb) => cb(null));
  }

  function onAuthChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  async function joinWaitlist(productSlug) {
    const { response, data } = await api('/waitlist', {
      method: 'POST',
      body: JSON.stringify({ product: productSlug || 'location-app' }),
    });
    return { ok: response.ok, status: response.status, data };
  }

  async function deleteAccount({ confirm, password }) {
    const { response, data } = await api('/account/delete', {
      method: 'POST',
      body: JSON.stringify({ confirm, password }),
    });
    return { ok: response.ok, status: response.status, data };
  }

  window.LocationAppAuth = { signUp, signIn, signOut, getUser, onAuthChange, joinWaitlist, deleteAccount, api };
})();
