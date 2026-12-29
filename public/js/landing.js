/* Keep the marketing copy in this object so the page sections stay easy to update. */
const COPY = {
  brand: 'GeoTeleport',
  routes: { signup: '/signup', signin: '/signin', download: '/downloads/GeoTeleport-macOS-arm64.zip', privacy: '/privacy.html', terms: '/terms.html', setup: '/setup.html', how: '#how' },
  nav: { signIn: 'Sign in', signUp: 'Sign up' },
  hero: {
    eyebrow: 'Native Mac app · macOS 14 or later',
    title: 'Your next location, right where you need it.',
    lede: 'Choose a place on the map, select your iPhone or Simulator, and test your app from somewhere new. GeoTeleport keeps the whole flow in one native Mac window.',
    primary: 'Download for Mac', secondary: 'Create an account',
    fine: 'A native app preview. No account needed. Apple silicon.',
  },
  how: { eyebrow: 'A simple, familiar flow', title: 'How it works', steps: [
    { n: '1', title: 'Choose a place', body: 'Search a landmark, select a saved favorite, or enter exact coordinates. Preview your target on Apple Maps.' },
    { n: '2', title: 'Select a device', body: 'GeoTeleport finds available iOS Simulators and supported iPhones or iPads connected to your Mac.' },
    { n: '3', title: 'Set the location', body: 'Apply the simulated location to test your app, then clear it to return to real GPS readings.' },
  ] },
  match: {
    eyebrow: 'A native Mac workflow', title: 'A clear view from place to device.',
    lede: 'Keep the map and device picker together. Choose a destination, check its coordinates, and know which device will receive the location before you apply it.',
    placeholder: 'Your location simulation stays under your control.',
    steps: [
      { k: '1', title: 'Explore on the map', body: 'Search Apple Maps or click to select a location.' },
      { k: '2', title: 'Enter coordinates', body: 'Set exact latitude and longitude when precision matters.' },
      { k: '3', title: 'Pick a target', body: 'Refresh connected devices and select the one you are testing.' },
      { k: '4', title: 'Reset when finished', body: 'Clear the simulation and return to the device’s real GPS.' },
    ],
  },
  group: { eyebrow: 'Places you return to', title: 'Keep your favorite test locations close.', lede: 'Save the places you use most, revisit recent destinations, and export a GPX waypoint for another tool. Your location workflow stays easy to pick up again.' },
  compare: {
    eyebrow: 'Built for the Mac', title: 'Your tools, together in one window.',
    lede: 'GeoTeleport brings map search, coordinate entry, device discovery, and location controls together in a native SwiftUI interface.',
    caption: 'GeoTeleport compared with a manual testing workflow', colTopic: 'Workflow', colTypical: 'Manual workflow', colUs: 'GeoTeleport',
    close: 'GeoTeleport is made for local development and testing with Apple’s device tools.',
    rows: [
      ['Choosing a location', 'Switch between maps, coordinate notes, and Xcode', 'Search or select on the map, then review coordinates in one place'],
      ['Selecting a test device', 'Find the correct Simulator or connected device separately', 'Refresh and choose from discovered iOS devices'],
      ['Repeating a test route', 'Look up the same coordinates again', 'Save favorites and revisit recent locations'],
      ['Returning to real GPS', 'Remember which simulation needs to be cleared', 'Clear the simulation from the same app'],
    ],
  },
  services: { eyebrow: 'Works with Apple developer tools', title: 'Use the devices you already test on.', lede: 'GeoTeleport is a Mac app that calls Apple’s local developer tools to discover devices and apply location simulations.', items: [
    { id: 'iphone', name: 'iPhone & iPad', role: 'USB or Wi‑Fi with Xcode' },
    { id: 'sim', name: 'iOS Simulator', role: 'Installed Xcode runtimes' },
    { id: 'map', name: 'Apple Maps', role: 'Search and select places' },
    { id: 'gpx', name: 'GPX waypoints', role: 'Export a saved location' },
  ] },
  trust: { eyebrow: 'Local by design', title: 'Your testing stays in your workflow.', privacy: 'Privacy policy', terms: 'Terms', items: [
    { title: 'No account required for Mac', body: 'The native app downloads and runs without a web login. An account is for the synced web workspace.' },
    { title: 'Device control from your Mac', body: 'Location simulation uses Apple’s Xcode tools on the Mac you are using.' },
    { title: 'Places saved locally', body: 'Favorites and recent locations are stored with the app on your Mac.' },
    { title: 'Clear what you set', body: 'Reset simulated GPS when your test is finished.' },
  ] },
  faq: { eyebrow: 'Before you download', title: 'Questions', items: [
    { q: 'Which Macs can run GeoTeleport?', a: 'The current download supports Apple silicon Macs running macOS 14 or later.' },
    { q: 'Do I need Xcode?', a: 'Yes. GeoTeleport uses Apple’s xcrun developer tools. Install Xcode and the iOS Simulator runtimes or device support you need.' },
    { q: 'Can I use an iPhone or iPad?', a: 'Yes. Connect over USB or Wi‑Fi and pair with Xcode. Enable Developer Mode if iOS asks.' },
    { q: 'Does the website control my device?', a: 'No. The website is for product information and downloads. Location control happens in the native Mac app.' },
    { q: 'Do I need an account?', a: 'The native Mac app does not require an account. Create a GeoTeleport account to use the web workspace and sync saved places and job history.' },
    { q: 'How do I restore real GPS?', a: 'Use the reset or clear location action in GeoTeleport to stop location simulation.' },
  ] },
  close: { title: 'Ready to see your app from somewhere new?', lede: 'Create an account for your web workspace, or download GeoTeleport for Mac.', primary: 'Create an account', secondary: 'Download for Mac', fine: 'Apple silicon · macOS 14+ · No account needed.' },
  footer: { privacy: 'Privacy', terms: 'Terms', setup: 'Setup guide', note: 'GeoTeleport is an independent Mac utility and is not affiliated with Apple.' },
  demo: {
    label: 'App preview', scenes: [{ id: 'map', label: 'Choose a place' }, { id: 'device', label: 'Pick a device' }, { id: 'set', label: 'Test location' }],
    messyTitle: 'Choose a location', messyNote: 'Select a place on the map or enter coordinates.',
    songs: [{ title: 'Shibuya Crossing', artist: 'Tokyo, Japan' }, { title: 'Eiffel Tower', artist: 'Paris, France' }, { title: 'Central Park', artist: 'New York, USA' }, { title: 'Myeongdong', artist: 'Seoul, South Korea' }],
    groupsTitle: 'Choose your device', groups: [{ name: 'iPhone 16 Pro', meta: 'USB · Connected', tone: 'de' }, { name: 'iOS Simulator', meta: 'Booted · Ready', tone: 'chill' }, { name: 'iPad Pro', meta: 'Wi‑Fi · Connected', tone: 'kpop' }],
    moveTitle: 'Location set · Shibuya Crossing', counts: [{ n: '35.6595', label: 'Latitude', kind: 'matched' }, { n: '139.7006', label: 'Longitude', kind: 'review' }, { n: 'Ready', label: 'iPhone 16 Pro', kind: 'matched' }],
    rows: [{ title: 'Shibuya Crossing', detail: 'Tokyo, Japan · Location active', kind: 'matched' }, { title: 'iPhone 16 Pro', detail: 'Connected by USB', kind: 'matched' }, { title: 'Reset location', detail: 'Return to real GPS when done', kind: 'review' }],
  },
};

// ─────────────────────────────────────────────
// DOM selectors & declarative copy binding helpers
// ─────────────────────────────────────────────

/**
 * Selects the first DOM element matching `sel` inside `root`.
 *
 * @param {string} sel - CSS selector string.
 * @param {ParentNode} [root=document] - Container element to search within.
 * @returns {Element|null} First matching element, or null if missing.
 */
const $ = (sel, root = document) => root.querySelector(sel);

/**
 * Selects all matching DOM elements as a standard JavaScript Array (instead of a NodeList).
 *
 * @param {string} sel - CSS selector string.
 * @param {ParentNode} [root=document] - Container element to search within.
 * @returns {Array<Element>} Matching elements array.
 */
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/**
 * Resolves a dot-separated lookup path (like `'hero.title'`) against the `COPY` dictionary.
 *
 * @param {string} path - Dot-delimited key path.
 * @returns {*} Looked-up string, object, or array, or undefined if missing.
 */
function read(path) {
  return path.split('.').reduce((obj, key) => (obj == null ? obj : obj[key]), COPY);
}

/**
 * Strips any internal `[CONFIRM: ...]` draft review wrappers so copy renders cleanly in the UI.
 *
 * @param {*} value - Raw string from `COPY`.
 * @returns {string} Display-ready copy text.
 */
function visible(value) {
  // Matches draft wrapper markers like `[CONFIRM: file import works]` and keeps only the inner text.
  return String(value).replace(/\[CONFIRM:\s*([^\]]*)\]/g, '$1');
}

/**
 * Pattern: Declarative DOM hydration — populates every `[data-copy]` text node and `[data-href]` link from `COPY`.
 * Uses `textContent` (never `innerHTML`) so copy strings cannot accidentally inject raw HTML.
 *
 * @returns {void}
 */
function fillCopy() {
  $$('[data-copy]').forEach((node) => {
    const value = read(node.dataset.copy);
    if (typeof value === 'string') node.textContent = visible(value);
  });
  $$('[data-href]').forEach((node) => {
    const href = read(node.dataset.href);
    if (typeof href === 'string') {
      node.setAttribute('href', href);
      if (href.endsWith('.zip')) node.setAttribute('download', '');
    }
  });
  document.title = `${visible(COPY.hero.title)} — ${COPY.brand}`;
}

/**
 * Creates a DOM element with optional CSS class and XSS-safe plain-text content.
 *
 * @param {string} tag - HTML tag name (e.g., `'li'`, `'article'`).
 * @param {string|null} className - Space-separated CSS classes, or null for none.
 * @param {*} [text] - Optional text assigned via `textContent`.
 * @returns {HTMLElement} Newly created element.
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = visible(text);
  return node;
}

// ─────────────────────────────────────────────
// Section renderers (How, Match, Comparison, Services, FAQ)
// ─────────────────────────────────────────────

/**
 * Renders the 3-step onboarding cards into `#how-steps`.
 *
 * @returns {void}
 */
function renderSteps() {
  const list = $('#how-steps');
  COPY.how.steps.forEach((step) => {
    const item = el('li', 'step');
    item.append(el('span', 'step-n', step.n), el('h3', null, step.title), el('p', null, step.body));
    list.append(item);
  });
}

/**
 * Renders the four-step location workflow into `#match-ladder`.
 *
 * @returns {void}
 */
function renderLadder() {
  const list = $('#match-ladder');
  COPY.match.steps.forEach((step) => {
    const item = el('li', 'ladder-step');
    item.append(el('span', 'step-n', step.k), el('h3', null, step.title), el('p', null, step.body));
    list.append(item);
  });
}

/**
 * Populates the saved-location visual grid inside `#group-visual`.
 *
 * @returns {void}
 */
function renderGroup() {
  const host = $('#group-visual');
  if (!host) return;
  const tones = ['geo', 'chill', 'kpop', 'am', 'file', 'de', 'chill', 'kpop'];
  const names = ['Seoul', 'New York', 'Tokyo', 'Paris', 'Taipei', 'Sydney', 'London', 'Singapore'];
  names.forEach((name, index) => {
    const card = el('article', 'art-card mosaic-card');
    card.append(el('span', `art-cover tone-${tones[index % tones.length]}`, ''), el('b', null, name));
    host.append(card);
  });
}

/**
 * Renders the side-by-side "First result" vs "Kept in view" comparison visual inside `#match-visual`.
 *
 * @returns {void}
 */
function renderVersus() {
  const host = $('#match-visual');
  if (!host) return;
  const before = el('article', 'versus-card');
  before.append(el('h3', null, 'Choose a place'));
  const old = el('div', 'result-row is-review'); old.append(el('b', null, '35.659494, 139.700556'), el('small', null, 'Coordinates entered'));
  before.append(old);
  const after = el('article', 'versus-card is-kept');
  after.append(el('h3', null, 'Ready to test'));
  const place = el('div', 'result-row is-matched'); place.append(el('b', null, 'Shibuya Crossing'), el('small', null, 'Tokyo, Japan'));
  const target = el('div', 'result-row is-matched'); target.append(el('b', null, 'iPhone 16 Pro'), el('small', null, 'Connected · Ready'));
  after.append(place, target);
  host.append(before, after);
}
/**
 * Builds one `<td>` comparison table cell with an `aria-hidden` status icon (`aria-hidden` hides decorative symbols from screen readers).
 *
 * @param {'yes'|'no'} kind - Visual cell variant.
 * @param {string} text - Cell description text.
 * @returns {HTMLTableCellElement} Formatted table cell.
 */
function scoreCell(kind, text) {
  const td = document.createElement('td');
  td.className = `score score-${kind}`;
  const icon = el('span', 'score-icon', kind === 'yes' ? '✓' : '✕');
  icon.setAttribute('aria-hidden', 'true');
  td.append(icon, el('p', null, text));
  return td;
}

/**
 * Renders the feature comparison table rows into `#compare-body`.
 *
 * @returns {void}
 */
function renderTable() {
  const body = $('#compare-body');
  COPY.compare.rows.forEach((row) => {
    const tr = document.createElement('tr');
    const topic = el('th', null, row[0]);
    topic.scope = 'row';
    tr.append(topic, scoreCell('no', row[1]), scoreCell('yes', row[2]));
    body.append(tr);
  });
}

// Inline GeoTeleport marks. These are small authored UI glyphs, not third-party logos.
const LOGOS = {
  iphone: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="13" y="5" width="22" height="38" rx="6" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M20 10h8M22 37h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  sim: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="8" width="34" height="30" rx="5" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M17 43h14M24 38v5M14 17h20M17 23h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  map: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 43s14-13 14-25a14 14 0 1 0-28 0c0 12 14 25 14 25Z" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="24" cy="18" r="5" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>',
  gpx: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 37V11l11 4 10-5 11 4v25l-11-4-10 5-11-3Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M19 15v25M29 10v25" stroke="currentColor" stroke-width="2"/><circle cx="29" cy="23" r="3" fill="currentColor"/></svg>',
};

/**
 * Populates the device and location capability tiles inside `#service-grid`.
 *
 * @returns {void}
 * Gotchas: `mark.innerHTML` is safe only because `LOGOS` is a static developer-authored dictionary, never user input.
 */
function renderServices() {
  const list = $('#service-grid');
  COPY.services.items.forEach((item) => {
    const li = el('li', 'service-tile');
    const mark = el('span', 'service-logo');
    mark.innerHTML = LOGOS[item.id] || '';
    const copy = el('span', 'service-copy');
    copy.append(el('b', null, item.name));
    if (item.role) copy.append(el('small', null, item.role));
    li.append(mark, copy);
    list.append(li);
  });
}

/**
 * Renders the privacy and control guarantees list inside `#trust-grid`.
 *
 * @returns {void}
 */
function renderTrust() {
  const list = $('#trust-grid');
  COPY.trust.items.forEach((item) => {
    const li = el('li');
    if (item.title) li.append(el('h3', null, item.title));
    li.append(el('p', null, item.body));
    list.append(li);
  });
}

/**
 * Renders expandable `<details>` accordion FAQ items inside `#faq-list`.
 *
 * @returns {void}
 */
function renderFaq() {
  const list = $('#faq-list');
  COPY.faq.items.forEach((item) => {
    const details = document.createElement('details');
    const summary = el('summary', null, item.q);
    details.append(summary, el('p', null, item.a));
    list.append(details);
  });
}

// ─────────────────────────────────────────────
// Interactive hero demo & scene switcher
// ─────────────────────────────────────────────

/**
 * Builds one sample place row for the location scene in the interactive hero demo.
 *
 * @param {{title: string, artist: string}} song - Sample location and its city.
 * @param {number} index - Zero-based row index used to cycle art gradient tones.
 * @returns {HTMLElement} Styled song row element.
 */
function songRow(song, index) {
  const row = el('div', 'song-row');
  row.append(el('span', `row-art tone-${['kpop', 'chill', 'de', 'am', 'file'][index % 5]}`, ''), el('b', null, song.title), el('small', null, song.artist));
  return row;
}

/**
 * Builds either the "From" or "To" endpoint badge shown above the hero demo card.
 *
 * @param {string} label - Direction kicker (`'From'` or `'To'`).
 * @param {string} logo - Key inside `LOGOS` (e.g., `'yt'`, `'sp'`).
 * @param {string} name - Service display name.
 * @returns {HTMLElement} Route endpoint badge element.
 */
function routeEnd(label, logo, name) {
  const node = el('div', 'route-end');
  const mark = el('span', 'route-logo');
  mark.innerHTML = LOGOS[logo] || '';
  node.append(el('span', 'route-kicker', label), mark, el('b', null, name));
  return node;
}

/**
 * Populates the compact service strip in the "How it works" section (`#how-services`).
 *
 * @returns {void}
 */
function renderHowServices() {
  const list = $('#how-services');
  if (!list) return;
  COPY.services.items.forEach((item) => {
    const li = el('li', 'strip-tile');
    const mark = el('span', 'strip-logo');
    mark.innerHTML = LOGOS[item.id] || '';
    li.append(mark, el('span', null, item.name));
    list.append(li);
  });
}

/**
 * Renders the 3-tab interactive sample widget ("Liked songs" -> "Grouped" -> "Migration") inside `#demo`.
 *
 * @returns {void}
 * Gotchas: Attaches internal scene elements onto `host._scenes` so `showScene()` can toggle active state without re-querying DOM children.
 */
function renderDemo() {
  const demo = COPY.demo;
  const host = $('#demo');
  host.innerHTML = '';
  const bar = el('div', 'demo-bar');
  bar.append(el('span', 'demo-kicker', demo.label));
  const tabs = el('div', 'demo-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Sample');
  demo.scenes.forEach((scene, index) => {
    const btn = el('button', 'demo-tab', scene.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.dataset.scene = String(index);
    btn.addEventListener('click', () => showScene(index, true));
    tabs.append(btn);
  });
  bar.append(tabs);

  const messy = el('div', 'demo-scene');
  messy.append(el('h3', null, demo.messyTitle), el('p', 'demo-note', demo.messyNote));
  demo.songs.forEach((place, index) => messy.append(placeRow(place, index)));

  const route = el('div', 'demo-route');
  route.append(routeEnd('Place', 'map', 'Apple Maps'), el('span', 'demo-arrow', '→'), routeEnd('Device', 'iphone', 'Your iPhone'));
  const grouped = el('div', 'demo-scene');
  grouped.append(el('h3', null, demo.groupsTitle));
  const grid = el('div', 'group-grid');
  demo.groups.forEach((group) => {
    const card = el('article', 'art-card');
    card.append(el('span', `art-cover tone-${group.tone}`, ''), el('b', null, group.name), el('small', null, group.meta));
    grid.append(card);
  });
  grouped.append(grid);

  const moved = el('div', 'demo-scene');
  moved.append(el('h3', null, demo.moveTitle));
  const counts = el('div', 'count-row');
  demo.counts.forEach((count) => {
    const cell = el('div', `count count-${count.kind}`);
    cell.append(el('b', null, count.n), el('span', null, count.label));
    counts.append(cell);
  });
  moved.append(counts);
  demo.rows.forEach((row) => {
    const line = el('div', `result-row is-${row.kind}`);
    line.append(el('b', null, row.title), el('small', null, row.detail));
    moved.append(line);
  });

  host.append(bar, route, messy, grouped, moved);
  host._scenes = [messy, grouped, moved];
}

let sceneIndex = 0;
let sceneTimer = 0;

/**
 * Switches the hero demo widget to a specific scene tab and optionally resets the auto-advance timer.
 *
 * @param {number} index - Zero-based scene index (`0` = Liked songs, `1` = Grouped, `2` = Migration).
 * @param {boolean} pause - True when triggered by a user click so the auto-cycle timer resets cleanly.
 * @returns {void}
 */
function showScene(index, pause) {
  const host = $('#demo');
  const scenes = host._scenes || [];
  sceneIndex = index % scenes.length;
  scenes.forEach((scene, i) => scene.classList.toggle('is-on', i === sceneIndex));
  $$('.demo-tab').forEach((tab, i) => {
    const on = i === sceneIndex;
    tab.classList.toggle('is-on', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (pause) restartTimer();
}

/**
 * Restarts the 4.2-second hero demo slideshow timer unless the visitor enabled `prefers-reduced-motion` (OS accessibility setting asking sites not to auto-animate).
 *
 * @returns {void}
 */
function restartTimer() {
  clearInterval(sceneTimer);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  sceneTimer = setInterval(() => showScene(sceneIndex + 1, false), 4200);
}

// ─────────────────────────────────────────────
// Static-site page boot
// ─────────────────────────────────────────────

fillCopy();
renderSteps();
renderHowServices();
renderLadder();
renderGroup();
renderVersus();
renderTable();
renderServices();
renderTrust();
renderFaq();
renderDemo();
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// If animations are disabled for accessibility, jump directly to scene 2 (final "Migration" view) instead of leaving scene 0 frozen.
showScene(reduceMotion ? 2 : 0, false);
if (!reduceMotion) restartTimer();
