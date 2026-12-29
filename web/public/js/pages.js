(function () {
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function $(sel, root) { return (root || document).querySelector(sel); }

  function setAlert(el, kind, text) {
    if (!el) return;
    el.hidden = !text;
    el.className = 'alert alert-' + kind;
    el.textContent = text || '';
  }

  function queryIntent() {
    return new URLSearchParams(window.location.search).get('intent') || '';
  }

  function updatePwRules(panel, pw, showErrors) {
    const rules = {
      len: pw.length >= 10,
      letter: /[A-Za-z]/.test(pw),
      num: /[0-9]/.test(pw),
    };
    panel.querySelectorAll('[data-pw-rule]').forEach((li) => {
      const key = li.getAttribute('data-pw-rule');
      const met = !!rules[key];
      if (!pw && !showErrors) li.removeAttribute('data-met');
      else li.setAttribute('data-met', met ? 'true' : 'false');
      const mark = li.querySelector('[data-rule-icon]');
      if (mark) mark.textContent = met ? '✓' : (pw || showErrors ? '✕' : '•');
    });
    return rules.len && rules.letter && rules.num;
  }

  document.addEventListener('click', (event) => {
    const pwToggle = event.target.closest('[data-pw-toggle]');
    if (!pwToggle) return;
    const input = document.getElementById(pwToggle.getAttribute('data-pw-toggle'));
    if (!input) return;
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    pwToggle.setAttribute('aria-pressed', showing ? 'false' : 'true');
    pwToggle.textContent = showing ? 'Show' : 'Hide';
  });

  async function joinThenConfirm() {
    const result = await window.LocationAppAuth.joinWaitlist('location-app');
    if (!result.ok) {
      window.location.assign('/waitlist/confirmed?product=location-app');
      return;
    }
    window.location.assign('/waitlist/confirmed?product=location-app');
  }

  async function bootAuth() {
    const root = document.querySelector('[data-auth-page]');
    if (!root) return;
    const page = root.getAttribute('data-auth-page');
    const alertBox = $('[data-form-alert]', root);
    const form = $('form', root);
    const session = await fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({ configured: false }));

    if (!session.configured && page !== 'check-email' && page !== 'verify-email') {
      setAlert(alertBox, 'review', "Sign-in isn't open yet.");
      if (form) {
        form.querySelectorAll('input,button').forEach((el) => { el.disabled = true; });
      }
      return;
    }

    if (session.user && page === 'signup') {
      if (queryIntent() === 'waitlist') {
        await joinThenConfirm();
        return;
      }
      window.location.assign('/account');
      return;
    }

    if (session.user && page === 'signin') {
      if (queryIntent() === 'waitlist') {
        window.location.assign('/waitlist?product=location-app&intent=waitlist');
        return;
      }
      window.location.assign('/account');
      return;
    }

    if (page === 'reset-password') {
      if (!session.user) {
        const okWrap = $('[data-reset-form]', root);
        const badWrap = $('[data-verify-expired]', root);
        if (okWrap) okWrap.hidden = true;
        if (badWrap) badWrap.hidden = false;
        return;
      }
    }

    if (!form) return;

    const livePw = form.querySelector('[data-live-pw]');
    if (livePw) {
      livePw.addEventListener('input', () => updatePwRules(root, livePw.value, false));
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setAlert(alertBox, 'error', '');
      const emailInput = form.querySelector('input[type="email"]');
      const pwInput = form.querySelector('input[data-field="password"]');
      const ageInput = form.querySelector('input[name="age16"]');
      const submitBtn = form.querySelector('button[type="submit"]');
      let hasError = false;

      if (emailInput) {
        const err = form.querySelector('[data-error-email]');
        const value = emailInput.value.trim();
        if (!value || !EMAIL_RE.test(value)) {
          emailInput.setAttribute('aria-invalid', 'true');
          if (err) {
            err.hidden = false;
            err.textContent = !value ? 'Enter your email address.' : 'Enter a valid email address, like name@example.com.';
          }
          hasError = true;
        } else {
          emailInput.removeAttribute('aria-invalid');
          if (err) err.hidden = true;
        }
      }

      if (pwInput) {
        const err = form.querySelector('[data-error-password]');
        if (pwInput.hasAttribute('data-live-pw')) {
          const ok = updatePwRules(root, pwInput.value, true);
          if (!ok) {
            pwInput.setAttribute('aria-invalid', 'true');
            if (err) { err.hidden = false; err.textContent = 'Password must meet all three rules below.'; }
            hasError = true;
          } else {
            pwInput.removeAttribute('aria-invalid');
            if (err) err.hidden = true;
          }
        } else if (!pwInput.value) {
          pwInput.setAttribute('aria-invalid', 'true');
          if (err) { err.hidden = false; err.textContent = 'Enter your password.'; }
          hasError = true;
        }
      }

      if (ageInput && !ageInput.checked) {
        const err = form.querySelector('[data-error-age]');
        ageInput.setAttribute('aria-invalid', 'true');
        if (err) {
          err.hidden = false;
          err.textContent = "Confirm that you're 16 or older.";
        }
        hasError = true;
      } else if (ageInput) {
        ageInput.removeAttribute('aria-invalid');
        const err = form.querySelector('[data-error-age]');
        if (err) err.hidden = true;
      }

      if (hasError) return;

      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');

      try {
        if (page === 'signin') {
          const result = await window.LocationAppAuth.signIn({
            email: emailInput.value.trim(),
            password: pwInput.value,
          });
          if (!result.ok) {
            setAlert(alertBox, 'error', result.code === 'rate_limited'
              ? 'Too many attempts. Please wait and try again.'
              : "Email or password didn't match.");
            return;
          }
          if (queryIntent() === 'waitlist') {
            window.location.assign('/waitlist?product=location-app&intent=waitlist');
          } else {
            window.location.assign('/account');
          }
        } else if (page === 'signup') {
          const result = await window.LocationAppAuth.signUp({
            email: emailInput.value.trim(),
            password: pwInput.value,
            age16: Boolean(ageInput && ageInput.checked),
            intent: queryIntent(),
          });
          if (!result.ok) {
            if (result.code === 'account_exists') {
              setAlert(alertBox, 'error', 'An account with this email already exists. Sign in instead or reset your password.');
            } else if (result.code === 'weak_password') {
              setAlert(alertBox, 'error', 'Password must meet all three rules below.');
            } else if (result.code === 'age_required') {
              setAlert(alertBox, 'error', "Confirm that you're 16 or older.");
            } else {
              setAlert(alertBox, 'error', "Couldn't reach the server. Check your connection and try again. Nothing was changed.");
            }
            return;
          }
          if (result.needsConfirmation) {
            window.location.assign('/check-email?flow=signup&product=location-app&intent=waitlist');
          } else if (queryIntent() === 'waitlist') {
            await joinThenConfirm();
          } else {
            window.location.assign('/account');
          }
        } else if (page === 'forgot-password') {
          await window.LocationAppAuth.api('/api/auth/forgot', {
            method: 'POST',
            body: JSON.stringify({ email: emailInput.value.trim() }),
          });
          window.location.assign('/check-email?flow=reset');
        } else if (page === 'reset-password') {
          const { response } = await window.LocationAppAuth.api('/api/auth/reset', {
            method: 'POST',
            body: JSON.stringify({ password: pwInput.value }),
          });
          if (!response.ok) {
            setAlert(alertBox, 'error', 'This link has expired. Request a new reset link.');
            return;
          }
          window.location.assign('/signin');
        }
      } catch {
        setAlert(alertBox, 'error', "Couldn't reach the server. Check your connection and try again. Nothing was changed.");
      } finally {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
      }
    });
  }

  async function bootJoin() {
    const root = document.querySelector('[data-waitlist-join]');
    if (!root) return;
    const session = await fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({ configured: false, user: null }));
    const alertBox = root.querySelector('[data-form-alert]');
    if (!session.configured) {
      setAlert(alertBox, 'review', "Sign-in isn't open yet.");
      root.querySelectorAll('button').forEach((el) => { el.disabled = true; });
      return;
    }
    if (!session.user) {
      window.location.replace('/signin?product=location-app&intent=waitlist');
      return;
    }
    const state = await window.LocationAppAuth.waitlistState();
    if (state.ok && state.data && state.data.onList) {
      window.location.replace('/waitlist/confirmed?product=location-app');
      return;
    }
    const btn = root.querySelector('[data-join-waitlist]');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const result = await window.LocationAppAuth.joinWaitlist('location-app');
      if (!result.ok) {
        setAlert(alertBox, 'error', (result.data && result.data.message) || "The waitlist isn't open yet.");
        btn.disabled = false;
        return;
      }
      window.location.assign('/waitlist/confirmed?product=location-app');
    });
  }

  async function bootConfirmed() {
    const root = document.querySelector('[data-waitlist-confirmed]');
    if (!root) return;
    const session = await fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({ configured: false, user: null }));
    const newWrap = root.querySelector('[data-wl-new]');
    const alreadyWrap = root.querySelector('[data-wl-already]');
    const joinWrap = root.querySelector('[data-wl-join]');
    const closedWrap = root.querySelector('[data-wl-closed]');

    if (!session.configured) {
      if (newWrap) newWrap.hidden = true;
      if (alreadyWrap) alreadyWrap.hidden = true;
      if (joinWrap) joinWrap.hidden = true;
      if (closedWrap) {
        closedWrap.hidden = false;
        closedWrap.querySelector('[data-closed-copy]').textContent = "Sign-in isn't open yet.";
      }
      return;
    }
    if (!session.user) {
      window.location.replace('/signin?product=location-app&intent=waitlist');
      return;
    }

    const serverState = root.getAttribute('data-server-state') || '';
    let state = serverState;
    const lookup = await window.LocationAppAuth.waitlistState();
    if (lookup.ok && lookup.data && lookup.data.state) state = lookup.data.state;
    if (!state) state = 'not-joined';

    if (newWrap) newWrap.hidden = state !== 'new';
    if (alreadyWrap) alreadyWrap.hidden = state !== 'already';
    if (joinWrap) joinWrap.hidden = state !== 'not-joined';
    if (closedWrap) closedWrap.hidden = state !== 'not-open';

    const joinBtn = root.querySelector('[data-join-waitlist]');
    if (joinBtn) {
      joinBtn.addEventListener('click', async () => {
        joinBtn.disabled = true;
        const result = await window.LocationAppAuth.joinWaitlist('location-app');
        if (!result.ok) {
          if (closedWrap) {
            if (newWrap) newWrap.hidden = true;
            if (alreadyWrap) alreadyWrap.hidden = true;
            if (joinWrap) joinWrap.hidden = true;
            closedWrap.hidden = false;
            closedWrap.querySelector('[data-closed-copy]').textContent = "The waitlist isn't open yet.";
          }
          joinBtn.disabled = false;
          return;
        }
        window.location.assign('/waitlist/confirmed?product=location-app');
      });
    }
  }

  async function bootAccount() {
    const root = document.querySelector('[data-account-page]');
    if (!root) return;
    const session = await fetch('/api/session', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({ configured: false, user: null }));
    const alertBox = root.querySelector('[data-form-alert]');
    const emailEl = root.querySelector('[data-user-email]');
    if (!session.configured) {
      setAlert(alertBox, 'review', "Sign-in isn't open yet.");
      root.querySelectorAll('input,button').forEach((el) => { el.disabled = true; });
      return;
    }
    if (!session.user) {
      window.location.replace('/signin?product=location-app&intent=waitlist');
      return;
    }
    if (emailEl) emailEl.textContent = session.user.email;

    const form = root.querySelector('form');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const confirm = form.querySelector('#account-confirm').value.trim();
      const password = form.querySelector('#account-password').value;
      if (confirm !== 'DELETE' && !password) {
        setAlert(alertBox, 'error', 'Type DELETE or re-enter your password to confirm.');
        return;
      }
      const result = await window.LocationAppAuth.deleteAccount({ confirm, password });
      if (!result.ok) {
        setAlert(alertBox, 'error', (result.data && result.data.message) || 'Account deletion is not available yet.');
        return;
      }
      window.location.assign('/');
    });
  }

  bootAuth();
  bootJoin();
  bootConfirmed();
  bootAccount();
})();
