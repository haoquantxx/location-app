(function () {
  function csrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  window.LocationAppCsrf = { token: csrfToken };

  document.querySelectorAll('form').forEach((form) => {
    if (form.querySelector('input[name="csrf"]')) return;
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'csrf';
    input.value = csrfToken();
    form.appendChild(input);
  });

  const menuBtn = document.querySelector('[data-menu-button]');
  const menu = document.getElementById(menuBtn && menuBtn.getAttribute('aria-controls'));

  function menuLinks() {
    return menu ? Array.from(menu.querySelectorAll('a,button')) : [];
  }

  function setMenu(open) {
    if (!menuBtn || !menu) return;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menu.hidden = !open;
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) {
      const first = menuLinks()[0];
      if (first) first.focus();
    } else {
      menuBtn.focus();
    }
  }

  if (menuBtn && menu) {
    menu.hidden = true;
    menuBtn.addEventListener('click', () => {
      setMenu(menuBtn.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menuBtn.getAttribute('aria-expanded') === 'true') {
        event.preventDefault();
        setMenu(false);
      }
    });
    document.addEventListener('click', (event) => {
      if (menuBtn.getAttribute('aria-expanded') !== 'true') return;
      if (menu.contains(event.target) || menuBtn.contains(event.target)) return;
      setMenu(false);
    });
  }

  function applyHeader(user) {
    document.querySelectorAll('[data-auth-guest]').forEach((el) => {
      el.hidden = Boolean(user);
    });
    document.querySelectorAll('[data-auth-user]').forEach((el) => {
      el.hidden = !user;
    });
    document.body.setAttribute('data-signed-in', user ? 'true' : 'false');
  }

  async function bootHeader() {
    const session = await fetch('/api/session', { credentials: 'same-origin' })
      .then((r) => r.json())
      .catch(() => ({ user: null }));
    applyHeader(session && session.user);
    document.querySelectorAll('[data-sign-out]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const token = csrfToken();
        await fetch('/api/auth/signout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': token,
          },
          body: JSON.stringify({ csrf: token }),
        });
        window.location.assign('/');
      });
    });
  }

  bootHeader();
})();
