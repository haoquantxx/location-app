'use strict';

const PRODUCT_SLUG = 'location-app';

function trimSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

function createAuthAdapter(options = {}) {
  const supabaseUrl = trimSlash(options.supabaseUrl || '');
  const anonKey = String(options.anonKey || '');
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const configured = Boolean(supabaseUrl && anonKey);

  async function request(path, { method = 'GET', token, body, extraHeaders } = {}) {
    if (!configured) {
      const error = new Error('not_configured');
      error.code = 'not_configured';
      throw error;
    }
    const headers = {
      apikey: anonKey,
      Authorization: `Bearer ${token || anonKey}`,
      ...(extraHeaders || {}),
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetchImpl(`${supabaseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = { raw: text }; }
    }
    return { response, data };
  }

  function sessionFrom(data) {
    if (!data || !data.access_token) return null;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      expiresIn: data.expires_in || 3600,
      user: data.user && data.user.email ? { email: data.user.email, id: data.user.id } : null,
    };
  }

  async function signUp({ email, password, redirectTo }) {
    const query = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
    const { response, data } = await request(`/auth/v1/signup${query}`, {
      method: 'POST',
      body: { email, password },
    });
    if (response.status === 429) {
      return { ok: false, code: 'rate_limited', retryAfter: response.headers.get('Retry-After') };
    }
    if (!response.ok) {
      const message = String((data && (data.msg || data.error_description || data.message)) || '');
      if (/already|registered|exists/i.test(message) || response.status === 422) {
        return { ok: false, code: 'account_exists' };
      }
      if (/password/i.test(message)) return { ok: false, code: 'weak_password' };
      return { ok: false, code: 'signup_failed' };
    }
    const identities = data && data.user && data.user.identities;
    if (Array.isArray(identities) && identities.length === 0) {
      return { ok: false, code: 'account_exists' };
    }
    const session = sessionFrom(data);
    if (session) return { ok: true, session, needsConfirmation: false };
    return { ok: true, session: null, needsConfirmation: true, email };
  }

  async function signIn({ email, password }) {
    const { response, data } = await request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email, password },
    });
    if (response.status === 429) {
      return { ok: false, code: 'rate_limited', retryAfter: response.headers.get('Retry-After') };
    }
    if (!response.ok) return { ok: false, code: 'invalid_credentials' };
    const session = sessionFrom(data);
    if (!session) return { ok: false, code: 'invalid_credentials' };
    if (!session.user) {
      const user = await getUser(session.accessToken);
      session.user = user;
    }
    return { ok: true, session };
  }

  async function signOut(accessToken) {
    if (!accessToken) return { ok: true };
    try {
      await request('/auth/v1/logout', { method: 'POST', token: accessToken });
    } catch {
      // Local cookies are cleared by the caller even if revoke fails.
    }
    return { ok: true };
  }

  async function getUser(accessToken) {
    if (!accessToken) return null;
    const { response, data } = await request('/auth/v1/user', { token: accessToken });
    if (!response.ok || !data || !data.email) return null;
    return { email: data.email, id: data.id };
  }

  async function refresh(refreshToken) {
    if (!refreshToken) return null;
    const { response, data } = await request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: { refresh_token: refreshToken },
    });
    if (!response.ok) return null;
    return sessionFrom(data);
  }

  async function forgotPassword({ email, redirectTo }) {
    const { response } = await request('/auth/v1/recover', {
      method: 'POST',
      body: { email, redirect_to: redirectTo },
    });
    if (response.status === 429) {
      return { ok: false, code: 'rate_limited', retryAfter: response.headers.get('Retry-After') };
    }
    return { ok: true };
  }

  async function resetPassword({ accessToken, password }) {
    const { response, data } = await request('/auth/v1/user', {
      method: 'PUT',
      token: accessToken,
      body: { password },
    });
    if (!response.ok) {
      const message = String((data && (data.msg || data.message)) || '');
      if (/password/i.test(message)) return { ok: false, code: 'weak_password' };
      return { ok: false, code: 'expired_link' };
    }
    return { ok: true };
  }

  async function verifyEmail({ tokenHash, type }) {
    const { response, data } = await request('/auth/v1/verify', {
      method: 'POST',
      body: { token_hash: tokenHash, type: type || 'signup' },
    });
    if (!response.ok) return { ok: false, code: 'expired_link' };
    const session = sessionFrom(data);
    if (!session) return { ok: false, code: 'expired_link' };
    if (!session.user && session.accessToken) {
      session.user = await getUser(session.accessToken);
    }
    return { ok: true, session };
  }

  async function joinWaitlist(productSlug, extras = {}) {
    const product = typeof productSlug === 'string' ? productSlug : (productSlug && productSlug.product) || PRODUCT_SLUG;
    const accessToken = extras.accessToken || (typeof productSlug === 'object' && productSlug.accessToken);
    const { response, data } = await request('/rest/v1/rpc/join_waitlist', {
      method: 'POST',
      token: accessToken,
      extraHeaders: { Prefer: 'return=representation' },
      body: { p_product: product },
    });
    if (response.status === 404 || (data && (data.code === 'PGRST202' || data.code === '42883'))) {
      return { ok: false, code: 'not_open' };
    }
    if (!response.ok) return { ok: false, code: 'waitlist_failed', detail: data };
    if (data && (data.status === 'already_on_list' || data.already === true)) {
      return { ok: true, status: 'already_on_list', already: true };
    }
    if (data && (data.status === 'added' || data.status === 'joined')) {
      return { ok: true, status: 'added', already: false };
    }
    return { ok: true, status: 'added', already: false };
  }

  async function lookupWaitlist(productSlug, extras = {}) {
    const product = typeof productSlug === 'string' ? productSlug : PRODUCT_SLUG;
    const accessToken = extras.accessToken;
    const userId = extras.userId;
    const rpc = await request('/rest/v1/rpc/waitlist_status', {
      method: 'POST',
      token: accessToken,
      extraHeaders: { Prefer: 'return=representation' },
      body: { p_product: product },
    });
    if (rpc.response.ok && rpc.data) {
      const onList = rpc.data.on_list === true || rpc.data.status === 'already_on_list' || rpc.data.status === 'added' || rpc.data === true;
      return { ok: true, onList: Boolean(onList), source: 'rpc' };
    }
    if (userId) {
      const query = new URLSearchParams({
        select: 'user_id,product',
        user_id: `eq.${userId}`,
        product: `eq.${product}`,
      });
      const table = await request(`/rest/v1/waitlist?${query.toString()}`, {
        token: accessToken,
      });
      if (table.response.ok && Array.isArray(table.data)) {
        return { ok: true, onList: table.data.length > 0, source: 'table' };
      }
    }
    return { ok: false, code: 'lookup_unavailable' };
  }

  async function deleteAccount({ accessToken, password, email }) {
    if (password && email) {
      const check = await signIn({ email, password });
      if (!check.ok) return { ok: false, code: 'reconfirm_failed' };
    }
    const deleteUrl = extrasDeleteUrl();
    try {
      const response = await fetchImpl(deleteUrl, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      if (response.status === 404 || response.status === 501) {
        return { ok: false, code: 'not_available' };
      }
      if (!response.ok) return { ok: false, code: 'delete_failed' };
      return { ok: true };
    } catch {
      return { ok: false, code: 'not_available' };
    }
  }

  function extrasDeleteUrl() {
    if (process.env.ACCOUNT_DELETE_URL) return process.env.ACCOUNT_DELETE_URL;
    return `${supabaseUrl}/functions/v1/delete-account`;
  }

  return {
    configured,
    product: PRODUCT_SLUG,
    signUp,
    signIn,
    signOut,
    getUser,
    refresh,
    forgotPassword,
    resetPassword,
    verifyEmail,
    joinWaitlist,
    lookupWaitlist,
    deleteAccount,
  };
}

module.exports = { createAuthAdapter, PRODUCT_SLUG };
