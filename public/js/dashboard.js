(() => {
  const $ = selector => document.querySelector(selector);
  const state = { csrf: '', user: null, presets: [], favorites: [], devices: [], selectedPlace: null, jobs: [] };
  const labels = { home: 'Location', saved: 'Saved places', activity: 'Activity' };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));

  async function api(path, options = {}) {
    const method = options.method || 'GET';
    const headers = { ...(options.body ? { 'Content-Type':'application/json' } : {}), ...(options.headers || {}) };
    if (!['GET','HEAD'].includes(method)) headers['X-CSRF-Token'] = state.csrf;
    const response = await fetch(path, { ...options, method, headers, credentials:'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) location.href = `/signin?next=${encodeURIComponent('/app')}`;
      throw new Error(data.error || 'The request could not be completed.');
    }
    return data;
  }
  function toast(message, kind = '') {
    const node = $('#toast');
    node.textContent = message;
    node.className = `toast${kind ? ` is-${kind}` : ''}`;
    node.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.hidden = true; }, 4200);
  }
  function number(value, digits = 6) { return Number(value).toFixed(digits); }
  function setPlace(place) {
    state.selectedPlace = place;
    $('#latitude').value = number(place.latitude);
    $('#longitude').value = number(place.longitude);
    $('#favorite-name').value = place.name || '';
    $('#target-label').textContent = place.name || 'Selected coordinates';
    $('#target-subtitle').textContent = place.subtitle || `${number(place.latitude)}, ${number(place.longitude)}`;
    const marker = $('#map-marker');
    marker.style.left = `${Math.max(3, Math.min(97, ((Number(place.longitude) + 180) / 360) * 100))}%`;
    marker.style.top = `${Math.max(5, Math.min(88, ((90 - Number(place.latitude)) / 180) * 100))}%`;
    marker.hidden = false;
    updateActions();
  }
  function readCoordinateFields() {
    const latitude = Number($('#latitude').value), longitude = Number($('#longitude').value);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
    return { latitude, longitude };
  }
  function updateActions() {
    const point = readCoordinateFields();
    const hasDevice = Boolean($('#device-select').value);
    $('#apply-location').disabled = !point || !hasDevice;
    $('#export-gpx').disabled = !point;
    $('#clear-location').disabled = !hasDevice;
    if (point) {
      const marker = $('#map-marker');
      marker.style.left = `${Math.max(3, Math.min(97, ((point.longitude + 180) / 360) * 100))}%`;
      marker.style.top = `${Math.max(5, Math.min(88, ((90 - point.latitude) / 180) * 100))}%`;
      marker.hidden = false;
      if (!state.selectedPlace || point.latitude !== state.selectedPlace.latitude || point.longitude !== state.selectedPlace.longitude) {
        $('#target-label').textContent = 'Custom coordinates';
        $('#target-subtitle').textContent = `${number(point.latitude)}, ${number(point.longitude)}`;
      }
    }
  }
  function placeButton(place) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'preset-chip'; button.textContent = place.name;
    button.addEventListener('click', () => setPlace(place));
    return button;
  }
  function renderPresets() {
    const short = $('#preset-list'); short.replaceChildren();
    state.presets.slice(0, 5).forEach(place => short.append(placeButton(place)));
    const full = $('#saved-presets'); full.replaceChildren();
    state.presets.forEach(place => full.append(locationRow(place, false)));
  }
  function locationRow(place, removable) {
    const row = document.createElement('article'); row.className = 'location-row';
    const icon = document.createElement('span'); icon.className = 'location-icon'; icon.textContent = '⌖';
    const copy = document.createElement('div'); copy.className = 'location-copy';
    copy.innerHTML = `<b>${escape(place.name)}</b><small>${escape(place.subtitle || `${number(place.latitude)}, ${number(place.longitude)}`)} · ${number(place.latitude)}, ${number(place.longitude)}</small>`;
    const choose = document.createElement('button'); choose.type = 'button'; choose.className = 'text-button'; choose.textContent = 'Choose'; choose.addEventListener('click', () => { setPlace(place); navigate('home'); });
    row.append(icon, copy, choose);
    if (removable) { const del = document.createElement('button'); del.type = 'button'; del.className = 'text-button'; del.textContent = 'Remove'; del.addEventListener('click', () => removeFavorite(place)); row.append(del); }
    return row;
  }
  function renderFavorites() {
    const host = $('#favorites-list'); host.replaceChildren();
    if (!state.favorites.length) { const empty = document.createElement('div'); empty.className = 'location-empty'; empty.textContent = 'Save a place from the Location screen and it will appear here.'; host.append(empty); return; }
    state.favorites.forEach(place => host.append(locationRow(place, true)));
  }
  function renderDevices() {
    const select = $('#device-select'); select.replaceChildren();
    if (!state.devices.length) {
      const option = new Option('No iOS devices found', ''); select.add(option);
      $('#device-help').textContent = 'Start a Simulator or connect a device, then refresh. Xcode is required.';
    } else {
      select.add(new Option('Choose an iPhone, iPad, or Simulator', ''));
      state.devices.forEach(device => {
        const option = new Option(`${device.name} · ${device.kind === 'simulator' ? 'Simulator' : 'iPhone / iPad'} · ${device.state}`, device.id);
        option.dataset.kind = device.kind; select.add(option);
      });
      $('#device-help').textContent = `${state.devices.length} device${state.devices.length === 1 ? '' : 's'} found on this Mac.`;
    }
    updateActions();
  }
  function renderJobs() {
    const host = $('#jobs-list'); host.replaceChildren();
    if (!state.jobs.length) { const empty = document.createElement('div'); empty.className = 'location-empty'; empty.textContent = 'Your location actions will appear here.'; host.append(empty); return; }
    state.jobs.forEach(job => {
      const row = document.createElement('article'); row.className = 'job-row';
      const copy = document.createElement('div'); copy.className = 'job-copy';
      const action = job.job_type === 'clear_location' ? 'Reset location' : `Set location · ${job.payload?.deviceName || 'Device'}`;
      const detail = job.payload?.latitude == null ? 'Clear simulation' : `${number(job.payload.latitude)}, ${number(job.payload.longitude)}`;
      copy.innerHTML = `<b>${escape(action)}</b><small>${escape(detail)} · ${new Date(job.created_at).toLocaleString()}</small>`;
      const badge = document.createElement('span'); badge.className = `job-status ${escape(job.status)}`; badge.textContent = job.status;
      row.append(copy, badge);
      if (job.error) { const note = document.createElement('small'); note.className = 'job-error'; note.textContent = job.error; row.append(note); }
      host.append(row);
    });
  }
  async function loadAll() {
    const [locations, devices, jobs] = await Promise.all([api('/api/locations'), api('/api/devices'), api('/api/jobs')]);
    state.presets = locations.presets || []; state.favorites = locations.favorites || []; state.devices = devices.devices || []; state.jobs = jobs.jobs || [];
    renderPresets(); renderFavorites(); renderDevices(); renderJobs();
  }
  async function refreshDevices() {
    const button = $('#refresh-devices'); button.disabled = true; button.textContent = 'Looking…';
    try { state.devices = (await api('/api/devices')).devices || []; renderDevices(); }
    catch (error) { toast(error.message, 'error'); }
    finally { button.disabled = false; button.textContent = 'Refresh ↻'; }
  }
  function selectedDevice() {
    const option = $('#device-select').selectedOptions[0];
    if (!option?.value) return null;
    return { deviceId: option.value, deviceKind: option.dataset.kind };
  }
  async function enqueue(action) {
    const target = selectedDevice(), point = readCoordinateFields();
    if (!target) return toast('Choose a connected device first.', 'error');
    if (action === 'set' && !point) return toast('Enter valid latitude and longitude.', 'error');
    const data = { ...target, action: action === 'clear' ? 'clear' : 'set' };
    if (point) Object.assign(data, point, { label: $('#favorite-name').value.trim() });
    const result = await api('/api/jobs', { method: 'POST', body: JSON.stringify(data) });
    toast('Location action queued. Check Activity for progress.', 'good');
    if (result.job) { state.jobs.unshift(result.job); renderJobs(); }
    navigate('activity');
  }
  async function saveFavorite() {
    const point = readCoordinateFields(), name = $('#favorite-name').value.trim();
    if (!point) return toast('Enter valid latitude and longitude first.', 'error');
    if (!name) return toast('Add a name for this saved place.', 'error');
    const data = await api('/api/locations', { method: 'POST', body: JSON.stringify({ ...point, name, subtitle: $('#target-subtitle').textContent }) });
    state.favorites.unshift(data.favorite); renderFavorites(); toast('Place saved to your account.', 'good');
  }
  async function removeFavorite(place) {
    await api(`/api/locations/${encodeURIComponent(place.id)}`, { method: 'DELETE' });
    state.favorites = state.favorites.filter(item => item.id !== place.id); renderFavorites(); toast('Saved place removed.', 'good');
  }
  function navigate(view) {
    document.querySelectorAll('[data-view]').forEach(node => { node.hidden = node.dataset.view !== view; });
    document.querySelectorAll('[data-nav]').forEach(node => { const active = node.dataset.nav === view; node.classList.toggle('active', active); if (active) node.setAttribute('aria-current','page'); else node.removeAttribute('aria-current'); });
    document.querySelectorAll('[data-go]').forEach(node => node.classList.toggle('is-current', node.dataset.go === view));
    $('#crumb-view').textContent = labels[view] || 'Location';
    if (view === 'activity') loadJobs().catch(error => toast(error.message,'error'));
    if (view === 'saved') api('/api/locations').then(data => { state.favorites=data.favorites||[]; renderFavorites(); }).catch(error=>toast(error.message,'error'));
  }
  async function loadJobs() { state.jobs = (await api('/api/jobs')).jobs || []; renderJobs(); }
  async function boot() {
    const session = await api('/api/auth/session');
    state.csrf = session.csrfToken || '';
    if (!session.user) { location.href = `/signin?next=${encodeURIComponent('/app')}`; return; }
    state.user = session.user; $('#user-email').textContent = session.user.email || 'GeoTeleport account'; $('#user-avatar').textContent = (session.user.email || 'G').slice(0,1).toUpperCase();
    $('#db-status-note').textContent = 'Local database';
    $('#db-status-note').title = 'Favorites and jobs are stored in the local SQLite database on this Mac.';
    await loadAll();
  }
  document.querySelectorAll('[data-nav],[data-go]').forEach(node => node.addEventListener('click', () => navigate(node.dataset.nav || node.dataset.go)));
  $('#refresh-devices').addEventListener('click', () => refreshDevices().catch(error => toast(error.message,'error')));
  $('#refresh-jobs').addEventListener('click', () => loadJobs().catch(error => toast(error.message,'error')));
  $('#device-select').addEventListener('change', updateActions);
  $('#latitude').addEventListener('input', updateActions); $('#longitude').addEventListener('input', updateActions);
  $('#apply-location').addEventListener('click', () => enqueue('set').catch(error => toast(error.message,'error')));
  $('#clear-location').addEventListener('click', () => enqueue('clear').catch(error => toast(error.message,'error')));
  $('#save-favorite').addEventListener('click', () => saveFavorite().catch(error => toast(error.message,'error')));
  $('#export-gpx').addEventListener('click', () => { const point = readCoordinateFields(); if (!point) return; const name = $('#favorite-name').value.trim() || 'GeoTeleport location'; location.href = `/api/export/gpx?latitude=${encodeURIComponent(point.latitude)}&longitude=${encodeURIComponent(point.longitude)}&name=${encodeURIComponent(name)}`; });
  $('#signout').addEventListener('click', async () => { try { await api('/api/auth/signout',{method:'POST',body:'{}'}); location.href='/'; } catch(error) { toast(error.message,'error'); } });
  $('#geo-map').addEventListener('click', event => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    const y = Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height));
    setPlace({ name:'Map selection', subtitle:'Custom map coordinates', latitude:90-y*180, longitude:x*360-180 });
  });
  boot().catch(error => { if (error.message) toast(error.message,'error'); });
  setInterval(() => { if (!document.hidden) loadJobs().catch(() => {}); }, 5000);
})();


// Master Prompt: Billing Status, Stripe Checkout, Bug Report Modal, & Floating AI Support Chat
(function initGeoPortfolioWidgets() {
  const getCsrf = () => {
    const match = document.cookie.match(/(?:^|;\s*)gt_csrf=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  };
  const postJson = async (url, payload) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  const planPill = document.getElementById('plan-status-pill');
  const upgradeBtn = document.getElementById('upgrade-pro-btn');
  if (planPill) {
    fetch('/api/billing/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        planPill.textContent = data.paid ? `Plan: Pro (${data.status})` : 'Plan: Free';
        if (data.paid && upgradeBtn) upgradeBtn.hidden = true;
      })
      .catch(() => {});
  }

  if (upgradeBtn) {
    upgradeBtn.addEventListener('click', async () => {
      upgradeBtn.disabled = true;
      const { ok, data } = await postJson('/api/billing/checkout', {});
      upgradeBtn.disabled = false;
      if (ok && data.url) window.location.href = data.url;
      else alert(data.error || 'Stripe checkout is not configured yet.');
    });
  }

  const bugBtn = document.getElementById('open-bug-modal');
  const bugDialog = document.getElementById('bug-dialog');
  const bugForm = document.getElementById('bug-form');
  const bugCancel = document.getElementById('bug-cancel');
  const bugStatus = document.getElementById('bug-status');
  if (bugBtn && bugDialog) {
    bugBtn.addEventListener('click', () => { if (bugStatus) bugStatus.textContent = ''; bugDialog.showModal(); });
    if (bugCancel) bugCancel.addEventListener('click', () => bugDialog.close());
    if (bugForm) {
      bugForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('bug-subject')?.value?.trim() || '';
        const description = document.getElementById('bug-description')?.value?.trim() || '';
        const { ok, data } = await postJson('/api/bugs', { title, description, page: window.location.pathname });
        if (ok) {
          if (bugStatus) bugStatus.textContent = 'Bug report saved. Thank you!';
          bugForm.reset();
          setTimeout(() => bugDialog.close(), 900);
        } else if (bugStatus) {
          bugStatus.textContent = data.error || 'Could not submit bug report.';
        }
      });
    }
  }

  const chatToggle = document.getElementById('support-chat-toggle');
  const chatClose = document.getElementById('support-chat-close');
  const chatPanel = document.getElementById('support-chat-panel');
  const chatForm = document.getElementById('support-chat-form');
  const chatInput = document.getElementById('support-chat-input');
  const chatMessages = document.getElementById('support-messages');
  if (chatToggle && chatPanel) {
    const toggle = (open) => { chatPanel.hidden = !open; chatToggle.setAttribute('aria-expanded', String(open)); };
    chatToggle.addEventListener('click', () => toggle(chatPanel.hidden));
    if (chatClose) chatClose.addEventListener('click', () => toggle(false));
    if (chatForm && chatInput && chatMessages) {
      chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (!text) return;
        const userP = document.createElement('p'); userP.className = 'support-msg user'; userP.textContent = text;
        chatMessages.appendChild(userP); chatInput.value = '';
        const { data } = await postJson('/api/chat', { message: text });
        const botP = document.createElement('p'); botP.className = 'support-msg bot'; botP.textContent = data.reply || data.error || 'No response.';
        chatMessages.appendChild(botP);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      });
    }
  }
})();
