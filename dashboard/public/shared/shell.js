/* TDC Office shared shell (CONTRACT §6, DESIGN.md §5). Include on every page:
 *   <link rel="stylesheet" href="/shared/tdc.css">
 *   <script src="/shared/shell.js" defer></script>
 *   <body data-module="daysheet"> ... <main class="tdc-main"> ... </main>
 *
 * What it does:
 * - Draws a slim header (DESIGN.md §5, Ryan 2026-12-17): module name + date | practice logo in the
 *   middle | Lock, initials ▾ (name, Settings, My account, Dark/Light mode, Log out). Under it, a tab row
 *   with the page's own buttons (<nav class="tdc-actions">) that fit, More ▾ for the rest. The suite's
 *   mark sits at the top of the side rail.
 * - Phones (640px and narrower): mark + app name + initials; the page banner
 *   (.tdc-pagehead) and search row (.tdc-find) move into the header; status tiles
 *   (.tdc-stats) stay on the page as a sideways row; the bottom bar is Home, three apps and More.
 * - Light/dark theme (follows the device; the theme button overrides it).
 * - Fills in icons: <span data-icon="bell"></span> becomes the shared icon.
 * - Keeps the login alive while someone is using the page, and sends them to
 *   the lock or login screen when needed.
 * Modules can use window.TDC.icon(name) and window.TDC.ready (resolves to { me, nav }).
 */
(function () {
  'use strict';

  var ICONS = {
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    beaker: '<path d="M9 3h6M10 3v6.2L4.8 18.6A1.6 1.6 0 0 0 6.2 21h11.6a1.6 1.6 0 0 0 1.4-2.4L14 9.2V3M7 15h10"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    flask: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9"/>',
    tooth: '<path d="M7 3.5c-2.4 0-4 2-4 4.6 0 2.3 1 3.6 1.6 5.5.7 2.4.8 7.4 2.6 7.4 1.6 0 1.5-4.6 2.2-6 .4-.8 1-1.1 1.6-1.1s1.2.3 1.6 1.1c.7 1.4.6 6 2.2 6 1.8 0 1.9-5 2.6-7.4.6-1.9 1.6-3.2 1.6-5.5 0-2.6-1.6-4.6-4-4.6-1.8 0-2.6 1-4 1s-2.2-1-4-1z"/>',
    box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
    wrench: '<path d="M15 4.2a5 5 0 0 0-6 6.3L3.5 16a2.1 2.1 0 0 0 3 3L12 13.5a5 5 0 0 0 6.3-6l-3 3-2.6-.7-.7-2.6z"/>',
    home: '<path d="M3 11 12 4l9 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
    // CONTRACT §4 (#206, #224, Ryan): `shield` = insurance; `shield-check` = insurance that was
    // confirmed / verified. Shared Design's drawing.
    shield: '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z"/>',
    'shield-check': '<path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 16l-4-4 4-4M5 12h11"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    grid: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
    link: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    'sound-off': '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    pending: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3"/>',
    check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 4v4.5H8M12 8v4l3 2"/>',
    dollar: '<path d="M12 3v18M16.5 7.5c-.8-1.3-2.4-2-4.5-2-2.6 0-4.5 1.3-4.5 3.3 0 4.5 9 2.3 9 6.8 0 2-1.9 3.4-4.5 3.4-2.2 0-3.9-.8-4.7-2.2"/>',
    xray: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8.6 7.5c-1.3 0-2.1 1-2.1 2.3 0 1.5.6 2.4 1 4.2.3 1.4.6 2.5 1.3 2.5.6 0 .9-.9 1.1-2.1l.4-1.6h1.4l.4 1.6c.2 1.2.5 2.1 1.1 2.1.7 0 1-1.1 1.3-2.5.4-1.8 1-2.7 1-4.2 0-1.3-.8-2.3-2.1-2.3-1.1 0-1.8.6-3.4.6s-2.3-.6-3.4-.6z"/>',
    'phone-off': '<path d="M5.5 3.5H9l1.5 4-2.2 1.6a12 12 0 0 0 6.6 6.6l1.6-2.2 4 1.5v3.5a2 2 0 0 1-2 2A16 16 0 0 1 3.5 5.5a2 2 0 0 1 2-2z"/><path d="M21 3L3 21"/>',
    'user-plus': '<circle cx="9.5" cy="8" r="3.5"/><path d="M3.5 20a6 6 0 0 1 12 0M19 8v6M16 11h6"/>',
    // HR Portal (#557): an ID badge on a lanyard (app icon), and a certificate with a ribbon seal (licenses).
    badge: '<rect x="4.5" y="6" width="15" height="15" rx="2"/><path d="M10 3h4v4.5h-4zM9 17h6"/><circle cx="12" cy="12.5" r="2.2"/>',
    certificate: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M7 8h7M7 11h5"/><circle cx="17" cy="13" r="2.4"/><path d="M15.8 15.2 15 20l2-1.2 2 1.2-.8-4.8"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5M8.5 10l1.2 1.2L12 9M8.5 15.5l1.2 1.2L12 14.5M14 10.5h2M14 16h2"/>',
    checklist: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><path d="m5 6.9 1.6 1.6L9 5.5M14 6.75h7"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><path d="m5 17.4 1.6 1.6L9 16M14 17.25h7"/>', // Office Tasks (DESIGN.md, #64/#65)
    note: '<path d="M13 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6"/><path d="M8 8h8M8 12h8M8 16h3"/><path d="M14.5 21v-2.3l5-5 2.3 2.3-5 5z"/>',
    truck: '<path d="M2.5 6h11v10h-11zM13.5 9.5h4l3 3.5v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
    cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.3"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
    // Page icons for Settings (Dashboard #52); not app icons (CONTRACT §4 lists those).
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L3 9M4 13a8 8 0 0 0 14.6 4.5L21 15M3 4v5h5M21 20v-5h-5"/>',
    pulse: '<path d="M3 12h4l2.5-6 4.5 12 2.5-6H21"/>',
    pause: '<circle cx="12" cy="12" r="8.5"/><path d="M10 9v6M14 9v6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>'
  };

  function icon(name) {
    // Flex (an outside app, Ryan 2026-12-16): its own mark (DESIGN §5), the same size as the icons.
    if (name === 'flex') return '<img class="tdc-icon" src="/shared/flex-mark.png" alt="" aria-hidden="true">';
    return '<svg class="tdc-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.home) + '</svg>';
  }

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k]; // only ever our own icon markup
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function withIcon(node, name) { node.insertAdjacentHTML('afterbegin', icon(name)); return node; }

  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]:not([data-icon-done])').forEach(function (n) {
      n.setAttribute('data-icon-done', '');
      n.insertAdjacentHTML('afterbegin', icon(n.getAttribute('data-icon')));
    });
  }

  // ---------- Sounds and little celebrations (Ryan, 2026-12-14) ----------
  // Short, quiet tones made in the browser (no sound files), on by default at low volume, one
  // on/off per device in the account menu (localStorage "tdc-sound", the same key Office Tasks
  // uses). They play only after a person's own tap: a page refreshing itself never makes a sound.
  var SOUND_KEY = 'tdc-sound';
  var AC = null;
  function soundOn() { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; } }
  function audio() {
    if (!soundOn()) return null;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
    return AC && AC.state !== 'closed' ? AC : null;
  }
  var VOL = 0.07; // low: heard at the chair, not across the room
  function tone(ac, f, t0, dur, type, vol, f2) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime((vol || 1) * VOL, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  var SOUNDS = {
    tick: function (ac, t) { tone(ac, 1760, t, 0.07, 'triangle', 0.8); },
    untick: function (ac, t) { tone(ac, 1100, t, 0.06, 'triangle', 0.5); },
    chime: function (ac, t) { tone(ac, 880, t, 0.16, 'sine'); tone(ac, 1318.5, t + 0.09, 0.32, 'sine'); },
    finish: function (ac, t) { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(ac, f, t + i * 0.09, 0.45, 'sine', 1.1); }); },
    whoosh: function (ac, t) { tone(ac, 900, t, 0.22, 'sine', 0.6, 300); },
    bonk: function (ac, t) { tone(ac, 196, t, 0.16, 'triangle', 1.2); tone(ac, 147, t + 0.1, 0.22, 'triangle', 1.2); },
  };
  function sound(kind) {
    var ac = audio();
    if (!ac || !SOUNDS[kind]) return;
    try { SOUNDS[kind](ac, ac.currentTime + 0.01); } catch (e) { /* no sound is fine */ }
  }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // TDC.celebrate(el, 'chime' | 'finish' | 'tick' | 'whoosh' | 'bonk'): the sound plus a one-time
  // animation on el (a pop, a burst for "finish", a shake for "bonk").
  function celebrate(target, kind) {
    kind = kind || 'chime';
    sound(kind);
    if (!target || reduceMotion) return;
    var cls = kind === 'bonk' ? 'tdc-anim-shake' : kind === 'whoosh' ? 'tdc-anim-out' : 'tdc-anim-pop';
    target.classList.remove(cls); void target.offsetWidth; target.classList.add(cls);
    setTimeout(function () { target.classList.remove(cls); }, 900);
    if (kind === 'finish') burst(target);
  }
  function burst(target) {
    var r = target.getBoundingClientRect();
    var box = el('div', { 'class': 'tdc-burst', 'aria-hidden': 'true' });
    box.style.left = (r.left + r.width / 2) + 'px';
    box.style.top = (r.top + Math.min(r.height / 2, 40)) + 'px';
    for (var i = 0; i < 14; i++) {
      var d = el('i');
      var a = (Math.PI * 2 * i) / 14, dist = 40 + (i % 3) * 18;
      d.style.setProperty('--dx', Math.round(Math.cos(a) * dist) + 'px');
      d.style.setProperty('--dy', Math.round(Math.sin(a) * dist) + 'px');
      d.style.setProperty('--c', 'var(--tdc-' + ['ok', 'accent', 'info', 'warn'][i % 4] + ')');
      box.appendChild(d);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 900);
  }
  function renderSoundBtns() {
    document.querySelectorAll('[data-tdc-sound-btn]').forEach(function (b) {
      b.innerHTML = icon(soundOn() ? 'sound-off' : 'sound');
      b.appendChild(document.createTextNode(soundOn() ? 'Sound off' : 'Sound on'));
    });
  }
  function soundBtn() {
    var b = el('button', { type: 'button', 'data-tdc-sound-btn': '' });
    b.addEventListener('click', function () {
      try { localStorage.setItem(SOUND_KEY, soundOn() ? 'off' : 'on'); } catch (e) { /* private mode */ }
      renderSoundBtns();
      if (soundOn()) sound('chime');
    });
    b.innerHTML = icon(soundOn() ? 'sound-off' : 'sound');
    b.appendChild(document.createTextNode(soundOn() ? 'Sound off' : 'Sound on'));
    return b;
  }
  // Every checkbox and switch the person taps: a tick (and the box's pop, in CSS).
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!e.isTrusted || !t || t.type !== 'checkbox' || t.hasAttribute('data-tdc-quiet')) return;
    sound(t.checked ? 'tick' : 'untick');
  }, true);
  document.addEventListener('click', function (e) {
    var sw = e.isTrusted && e.target.closest && e.target.closest('.tdc-switch');
    if (sw && !sw.disabled) sound('tick');
  }, true);
  // A page reached by the person's own action (a Save, Confirm or Sign that came back here), not
  // a reload or a page refreshing itself, can mark its moment: data-tdc-celebrate="chime" on an
  // element plays once. A red message after a save gets the bonk and a shake.
  function pageMoments() {
    var navEntry = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    var fresh = !navEntry || navEntry.type !== 'reload';
    var fromHere = document.referrer && document.referrer.indexOf(location.origin) === 0;
    if (!fresh || !fromHere) return;
    var m = document.querySelector('[data-tdc-celebrate]');
    if (m) { celebrate(m, m.getAttribute('data-tdc-celebrate')); return; }
    var bad = document.querySelector('main .tdc-msg-alert, main .tdc-msg-error');
    if (bad) celebrate(bad, 'bonk');
  }

  // ---------- Theme (DESIGN.md §6) ----------
  var THEME_KEY = 'tdc-theme';
  var darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function storedTheme() { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } }
  function isDark() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return !!(darkMq && darkMq.matches);
  }
  function applyTheme(t) {
    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
    swapLogos();
    // The initials menu's theme item says what it will do (#103).
    document.querySelectorAll('[data-tdc-theme-btn]').forEach(function (b) {
      b.innerHTML = icon(isDark() ? 'sun' : 'moon');
      b.appendChild(document.createTextNode(isDark() ? 'Light mode' : 'Dark mode'));
    });
  }
  function toggleTheme() {
    var next = isDark() ? 'light' : 'dark';
    // Back to "follow the device" when the choice matches the device anyway.
    var device = darkMq && darkMq.matches ? 'dark' : 'light';
    try { if (next === device) localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, next); } catch (e) { /* private mode */ }
    applyTheme(next === device ? null : next);
  }
  // Logos: <img data-src-light="…" data-src-dark="…">
  function swapLogos() {
    var dark = isDark();
    document.querySelectorAll('img[data-src-dark]').forEach(function (img) {
      var want = dark ? img.getAttribute('data-src-dark') : img.getAttribute('data-src-light');
      if (want && img.getAttribute('src') !== want) img.setAttribute('src', want);
    });
  }
  applyTheme(storedTheme());
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', function () { applyTheme(storedTheme()); });

  // ---------- Talking to the Dashboard ----------
  function bg(url, opts) {
    opts = opts || {};
    opts.credentials = 'same-origin';
    opts.headers = Object.assign({ 'X-TDC-Background': '1', 'Accept': 'application/json' }, opts.headers || {});
    return fetch(url, opts);
  }
  function getJson(url) {
    return bg(url).then(function (r) {
      if (r.status === 401) { goLogin(); throw new Error('Logged out'); }
      if (r.status === 423) { goLock(); throw new Error('Locked'); }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function here() { return location.pathname + location.search; }
  function goLogin() { location.href = '/login?next=' + encodeURIComponent(here()); }
  function goLock() { location.href = '/lock?next=' + encodeURIComponent(here()); }

  // ---------- Header ----------
  var phoneMq = window.matchMedia ? window.matchMedia('(max-width: 640px)') : null;
  var isPhone = function () { return !!(phoneMq && phoneMq.matches); };
  var parts = {};

  function longDate(d) {
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }
  function greeting() {
    var h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }
  function initials(name) {
    var w = String(name || '').replace(/^(dr\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '').replace(/,.*$/, '').split(/\s+/).filter(function (x) { return /^[A-Za-z]/.test(x) && !/^(dds|dmd|rdh|md|phd|jr|sr)\.?$/i.test(x); });
    return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }

  function logoImg(cls, light, dark, alt) {
    var img = el('img', { 'class': cls, src: isDark() ? dark : light, 'data-src-light': light, 'data-src-dark': dark, alt: alt });
    return img;
  }

  function buildHeader() {
    var moduleId = document.body.getAttribute('data-module') || 'dashboard';
    var header = el('header', { 'class': 'tdc-header' });
    var row = el('div', { 'class': 'tdc-header-in' });

    var practice = 'Dental Office Suite'; // replaced by the practice's name once /api/nav answers
    // DESIGN.md §5 (#289): the logo sits on a white tile in the tinted header, so it's always the light one.
    // Ryan, 2026-12-14: the suite's mark (no words) top left, then the module's name, then the
    // practice's own logo in the middle. suite-mark.png is never replaced by an uploaded logo.
    var brand = el('a', { 'class': 'tdc-brand', href: '/', 'aria-label': practice + ' — Home' }, [
      logoImg('tdc-logo-mark', '/shared/suite-mark.png', '/shared/suite-mark.png', 'Dental Office Suite')
    ]);
    var center = el('div', { 'class': 'tdc-hcenter' });
    // The module chip + name is one button: Go to… on desktop, the Switch to… sheet on phones.
    var chip = el('span', { 'class': 'tdc-modchip', 'aria-hidden': 'true', html: icon(moduleId === 'dashboard' ? 'home' : 'grid') });
    var title = el('span', { 'class': 'tdc-appname-title', text: document.body.getAttribute('data-module-name') || (moduleId === 'dashboard' ? 'Dental Dashboard' : '') });
    var caret = el('span', { 'class': 'tdc-modswitch-caret', 'aria-hidden': 'true', html: icon('down') });
    var sw = el('button', { type: 'button', 'class': 'tdc-modswitch', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, [chip, title, caret]);
    var date = el('div', { 'class': 'tdc-appname-date' });
    var dateText = longDate(new Date());
    if (moduleId === 'dashboard' && location.pathname === '/') dateText += ' · ' + greeting();
    date.textContent = dateText;
    var appname = el('div', { 'class': 'tdc-appname' }, [sw, date]);

    // One line (#103): [page buttons][More ▾] then [Lock][initials ▾].
    var row1 = el('div', { 'class': 'tdc-hrow1' });
    var row2 = el('div', { 'class': 'tdc-hrow2' });
    var pageMoreBtn = el('button', { type: 'button', 'class': 'tdc-hctl tdc-pagemore-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, ['More']);
    pageMoreBtn.insertAdjacentHTML('beforeend', icon('down'));
    var pageMoreMenu = el('div', { 'class': 'tdc-menu tdc-pagemore-menu', 'aria-label': 'More page buttons', hidden: '' });
    var pageMore = el('div', { 'class': 'tdc-pop tdc-pagemore', hidden: '' }, [pageMoreBtn, pageMoreMenu]);
    pageMoreBtn.addEventListener('click', function (e) { e.stopPropagation(); toggle(pageMoreBtn, pageMoreMenu); });
    // Slim header (Ryan, 2026-12-17): the page buttons sit in their own tab row under the header line,
    // so the line itself is only the module name, the practice logo in the true middle, Lock and initials.
    var right = el('div', { 'class': 'tdc-hright' }, [row1]);
    var tabsIn = el('div', { 'class': 'tdc-pagetabs-in' }, [row2, pageMore]);
    var tabs = el('div', { 'class': 'tdc-pagetabs', hidden: '' }, [tabsIn]);
    var userBtn = el('button', { type: 'button', 'class': 'tdc-hctl tdc-user-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': 'Menu' });

    row.appendChild(brand); row.appendChild(appname); row.appendChild(center); row.appendChild(right); row.appendChild(userBtn);
    header.appendChild(row);
    header.appendChild(tabs);
    var phoneBox = el('div', { 'class': 'tdc-header-phone' });
    header.appendChild(phoneBox);
    document.body.insertBefore(header, document.body.firstChild);

    parts = { header: header, tabs: tabs, tabsIn: tabsIn, center: center, title: title, chip: chip, sw: sw, row1: row1, row2: row2, right: right, pageMore: pageMore, pageMoreBtn: pageMoreBtn, pageMoreMenu: pageMoreMenu, userBtn: userBtn, phoneBox: phoneBox, moduleId: moduleId };
  }

  var openMenu = null;
  function closeMenus() {
    if (!openMenu) return;
    openMenu.panel.hidden = true;
    if (openMenu.scrim) openMenu.scrim.hidden = true;
    openMenu.btn.setAttribute('aria-expanded', 'false');
    openMenu = null;
  }
  function toggle(btn, panel, scrim) {
    var wasOpen = openMenu && openMenu.panel === panel;
    closeMenus();
    if (wasOpen) return;
    panel.hidden = false;
    if (scrim) scrim.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    openMenu = { btn: btn, panel: panel, scrim: scrim };
    var first = panel.querySelector('a, button');
    if (first) first.focus();
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openMenu) { var b = openMenu.btn; closeMenus(); b.focus(); } });
  document.addEventListener('click', function (e) {
    if (openMenu && !openMenu.panel.contains(e.target) && !openMenu.btn.contains(e.target)) closeMenus();
  });

  function postForm(action, label, iconName, cls, next) {
    var f = el('form', { method: 'post', action: action });
    if (next) f.appendChild(el('input', { type: 'hidden', name: 'next', value: here() }));
    f.appendChild(withIcon(el('button', { type: 'submit', 'class': cls || '' }, [label]), iconName));
    return f;
  }

  function fillHeader(me, nav) {
    applyWidth(nav.width);
    if (nav && nav.practice) {
      document.querySelectorAll('.tdc-brand').forEach(function (a) { a.setAttribute('aria-label', nav.practice + ' — Home'); });
    }
    // The practice: its uploaded logo (Settings → Office), or its name when there's none.
    if (parts.center && nav) {
      parts.center.textContent = '';
      if (nav.practiceLogo) parts.center.appendChild(logoImg('tdc-practice-logo', '/shared/logo-horizontal.png', '/shared/logo-horizontal.png', nav.practice || 'Practice logo'));
      else if (nav.practice && nav.practice !== 'Dental Office Suite') parts.center.appendChild(el('span', { 'class': 'tdc-practice-name', text: nav.practice }));
    }
    var cur = (nav.modules || []).filter(function (m) { return m.id === parts.moduleId; })[0];
    if (cur && !parts.title.textContent) parts.title.textContent = cur.name;
    if (!parts.title.textContent) parts.title.textContent = 'Dental Dashboard';
    document.title = document.title || parts.title.textContent;

    // CONTRACT §6: a Demo data badge on every page while the gateway is
    // connected to the shared demo Open Dental. Modules don't draw their own.
    if (nav && nav.demo && !document.querySelector('.tdc-demo-badge')) {
      // Beside the title, not inside it, so a long title's ellipsis never hides it.
      // DESIGN.md §5 "Demo data badge" (#146): a button, so the explanation works on iPads and phones.
      var badge = el('button', { type: 'button', 'class': 'tdc-demo-badge tdc-compact', 'aria-label': 'Demo data: invented patients. Tap for details' });
      badge.innerHTML = icon('beaker') + '<span>Demo data</span>';
      badge.addEventListener('click', function () { toast('Demo Open Dental: invented patients. Nothing here reaches a real chart.'); });
      var titleRow = el('div', { 'class': 'tdc-title-row' });
      parts.sw.parentNode.insertBefore(titleRow, parts.sw);
      titleRow.appendChild(parts.sw);
      titleRow.appendChild(badge);
    }

    // Lock and initials ▾ (DESIGN.md §5 "One line in the suite", #103). The account menu is the
    // same on desktop as on phones: name, Settings, My account, Dark/Light mode, Log out.
    var row1 = parts.row1;
    buildSwitching(nav);
    if (nav.canLock) row1.appendChild(postForm('/lock', 'Lock', 'lock', 'tdc-hctl', true));
    var acctBtn = el('button', { type: 'button', 'class': 'tdc-hctl tdc-acct-btn', 'aria-haspopup': 'true', 'aria-expanded': 'false',
      'aria-label': initials(me.name) + ', menu for ' + me.name }, [el('span', { 'class': 'tdc-initials', text: initials(me.name) })]);
    acctBtn.insertAdjacentHTML('beforeend', icon('down'));
    var acctMenu = el('div', { 'class': 'tdc-menu tdc-acct-menu', 'aria-label': 'Account', hidden: '' });
    acctMenu.appendChild(el('h3', { text: me.name }));
    if (nav.settings) {
      var setLink = withIcon(el('a', { href: '/settings' }, ['Settings']), 'settings');
      if (location.pathname.indexOf('/settings') === 0) setLink.setAttribute('aria-current', 'page');
      acctMenu.appendChild(setLink);
    }
    var userLink = withIcon(el('a', { href: '/account' }, ['My account']), 'user');
    if (location.pathname === '/account') userLink.setAttribute('aria-current', 'page');
    acctMenu.appendChild(userLink);
    var themeBtn = el('button', { type: 'button', 'data-tdc-theme-btn': '' });
    themeBtn.addEventListener('click', toggleTheme);
    acctMenu.appendChild(themeBtn);
    acctMenu.appendChild(soundBtn());
    if (nav.ownerUnlocked) acctMenu.appendChild(postForm('/auth/relock', 'Lock owner numbers', 'lock', '', true)); // #441
    acctMenu.appendChild(postForm('/logout', 'Log out', 'logout'));
    acctBtn.addEventListener('click', function (e) { e.stopPropagation(); toggle(acctBtn, acctMenu); });
    row1.appendChild(el('div', { 'class': 'tdc-pop tdc-acct' }, [acctBtn, acctMenu]));
    applyTheme(storedTheme());
    renderSoundBtns();

    // Phone: initials ▾ opens the More sheet.
    parts.userBtn.appendChild(el('span', { 'class': 'tdc-initials', text: initials(me.name) }));
    // axe label-content-name-mismatch (#47): the accessible name starts with the visible initials.
    parts.userBtn.setAttribute('aria-label', initials(me.name) + ', menu for ' + me.name);
    parts.userBtn.insertAdjacentHTML('beforeend', icon('down'));
    buildMore(me, nav);
  }

  // ---------- Which module you're in, and switching modules (DESIGN.md §5, #289) ----------
  // The office's module order comes from /api/nav (Settings → Modules); this is the standard one,
  // used until it answers. A module's Alt number is its place in the order (Home 1), so it never
  // moves when another module is switched on or off.
  // Flex is last: an outside app in the bar when its address is set (Ryan, 2026-12-16).
  var ORDER = ['dashboard', 'daysheet', 'finder', 'insurance', 'planner', 'notes', 'numbers', 'lab', 'supply', 'tasks', 'hr', 'flex'];
  var SHORT = { flex: 'Flex', dashboard: 'Home', daysheet: 'Daysheet', finder: 'Finder', insurance: 'Insurance', planner: 'Planner', notes: 'Notes', voice: 'Voice', numbers: 'Numbers', lab: 'Lab', supply: 'Supply', tasks: 'Tasks', hr: 'HR' };
  // Kept for this browser tab only (sessionStorage). Paths only, never a query string:
  // patient details never go into browser storage (CONTRACT).
  function ss(k, v) {
    try {
      if (v === undefined) return JSON.parse(sessionStorage.getItem('tdc:' + k) || 'null');
      sessionStorage.setItem('tdc:' + k, JSON.stringify(v));
    } catch (e) { return null; }
    return null;
  }
  function modulesOf(nav) {
    var list = [{ id: 'dashboard', name: 'Home', short: 'Home', icon: 'home', home: '/', nav: [] }];
    (nav.modules || []).forEach(function (m) { list.push({ id: m.id, name: m.name, short: SHORT[m.id] || m.name, icon: m.icon, home: m.href, nav: m.nav || [] }); });
    (nav.links || []).forEach(function (l) { if (ORDER.indexOf(l.id) >= 0) list.push({ id: l.id, name: l.name, short: SHORT[l.id] || l.name, icon: l.icon, home: l.url, nav: [], external: true }); });
    var order = nav.order || ORDER;
    var rank = function (m) { var i = order.indexOf(m.id); return i < 0 ? 99 : i; };
    return list.map(function (m, i) {
      m.i = i;
      var r = order.indexOf(m.id);
      m.alt = r >= 0 && r < 9 ? r + 1 : 0;
      return m;
    }).sort(function (a, b) { return rank(a) - rank(b) || a.i - b.i; });
  }
  // "Back where you were": the page last open in that module, this tab; its home if it's the current one.
  function hrefOf(m) {
    if (m.external || m.id === 'dashboard' || m.id === parts.moduleId) return m.home;
    return ss('last:' + m.id) || m.home;
  }
  function samePath(a, b) { return String(a || '').replace(/[?#].*$/, '').replace(/\/+$/, '') === String(b || '').replace(/[?#].*$/, '').replace(/\/+$/, ''); }
  // Back inside a module (Ryan, 2026-12-16): a page below the module's main pages (a patient, a case,
  // a note) gets "‹ Back" at the start of its page header. Main pages: the module's home, its manifest
  // pages, and the page its header marks as current. Back returns to the page you came from in this
  // module, else to the main page you last used in it (this tab), else to the module's home.
  // Pages may bring their own <a class="tdc-back" href="…"> (it's kept), or opt out with data-tdc-noback.
  function drillBack(mods) {
    var cur = parts.moduleId, mod = mods.filter(function (m) { return m.id === cur; })[0];
    if (!mod || cur === 'dashboard' || mod.external) return;
    var path = location.pathname, base = String(mod.home || '').replace(/[?#].*$/, '');
    if (path.indexOf('/m/' + cur + '/settings') === 0) return; // Settings pages have their own Back
    var head = document.querySelector('.tdc-pagehead');
    // A main page opened on one patient (?pat=, e.g. Smart Notes, Treatment Planner: Ryan 2026-12-17) is a
    // drill-down too, and so is any page whose banner says so with data-tdc-back.
    var onePatient = /^\d{1,9}$/.test(new URLSearchParams(location.search).get('pat') || '');
    var forced = !!(head && head.hasAttribute('data-tdc-back'));
    var main = !onePatient && !forced && (samePath(base, path) || mod.nav.some(function (x) { return samePath(x.href, path); }) ||
      !!document.querySelector('.tdc-actions [aria-current="page"]'));
    if (main) { ss('main:' + cur, path); return; } // paths only, never a query string
    if (!head || head.hasAttribute('data-tdc-noback') || head.querySelector('.tdc-back')) return;
    var h = head.querySelector('h1, h2') || head;
    var fallback = (forced && head.getAttribute('data-tdc-back')) || ss('main:' + cur) || base || '/';
    var a = el('a', { 'class': 'tdc-back', href: fallback, text: '‹ Back' });
    a.setAttribute('aria-label', 'Back');
    a.addEventListener('click', function (e) {
      var ref = '';
      try { ref = document.referrer ? new URL(document.referrer) : ''; } catch (x) { ref = ''; }
      if (!ref || ref.origin !== location.origin || (ref.pathname === path && ref.search === location.search)) return;
      if (ref.pathname.indexOf('/m/' + cur + '/') !== 0 && !samePath(ref.pathname, base)) return;
      if (window.history.length < 2) return;
      e.preventDefault();
      window.history.back();
    });
    h.insertBefore(a, h.firstChild);
  }
  function rememberPage(mods) {
    var cur = parts.moduleId, path = location.pathname;
    if (cur !== 'dashboard') ss('last:' + cur, path);
    var mod = mods.filter(function (m) { return m.id === cur; })[0];
    var label = '';
    if (cur === 'dashboard') label = path === '/' ? 'Home' : (document.title || '').split(' · ')[0];
    else if (mod) {
      // Only labels from the module's own manifest: a page title could hold a patient's name.
      var n = mod.nav.filter(function (x) { return samePath(x.href, path); })[0];
      label = n ? n.label : samePath(mod.home, path) ? mod.name : '';
    }
    if (!label || !mod) return;
    var recent = (ss('recent') || []).filter(function (r) { return r.p !== path; });
    recent.unshift({ p: path, label: label.slice(0, 60), mod: cur });
    ss('recent', recent.slice(0, 6));
  }
  function goTo(m, newTab) {
    var href = hrefOf(m);
    if (m.external || newTab) window.open(href, '_blank', 'noopener'); else location.href = href;
  }
  function countBadge(id, counts) {
    var c = counts && counts[id];
    if (!c || id === parts.moduleId) return null;
    // The pill holds a number only: tile values like "4 to check" were cut off ("4 to che").
    var n = String(c.value == null ? '' : c.value).match(/^\s*(\d[\d,]*)/);
    if (!n) return null;
    return el('span', { 'class': 'tdc-modbar-count', 'data-status': c.status, text: n[1], title: String(c.value) });
  }
  function pillLink(m, cls) {
    var a = el('a', { 'class': cls, href: hrefOf(m), 'data-module': m.id }, [el('span', { 'class': 'tdc-modbar-icon', 'aria-hidden': 'true', html: icon(m.icon) }), el('span', { 'class': 'tdc-modbar-name', text: m.short })]);
    if (m.external) { a.target = '_blank'; a.rel = 'noopener'; }
    if (m.id === parts.moduleId && !(m.id === 'dashboard' && /^\/settings(\/|$)/.test(location.pathname))) a.setAttribute('aria-current', 'page');
    return a;
  }
  function typing(t) { return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }

  // ---------- Patient menu and patient search (DESIGN §5, CONTRACT §4 patients; Ryan, 2026-12-22) ----------
  // A module marks a patient row with data-tdc-patient="<PatNum>"; here it gets a ⋯ button whose menu
  // opens that patient in the other modules (and Flex). Only the patient number is ever used.
  var patLinks = [], patFlex = '', patSearch = '';
  function patientSetup(nav) {
    var order = nav.order || ORDER;
    var rank = function (id) { var i = order.indexOf(id); return i < 0 ? 99 : i; };
    var withP = (nav.modules || []).filter(function (m) { return m.patients; }).sort(function (a, b) { return rank(a.id) - rank(b.id); });
    patLinks = withP.filter(function (m) { return m.patients.open; }).map(function (m) { return { id: m.id, label: m.patients.label, open: m.patients.open, icon: m.icon }; });
    var s0 = withP.filter(function (m) { return m.patients.search; })[0];
    patSearch = s0 ? s0.patients.search : '';
    var f = (nav.links || []).filter(function (l) { return l.id === 'flex'; })[0];
    patFlex = f && /^https:\/\//.test(f.url) ? String(f.url).replace(/\/+$/, '') : '';
  }
  function patientItems(patNum, hasFlex, all) {
    var out = patLinks.filter(function (l) { return all || l.id !== parts.moduleId; }).map(function (l) {
      return { text: l.label, href: l.open.split('{patnum}').join(patNum), icon: l.icon, id: l.id };
    });
    if (patFlex && !hasFlex) out.push({ text: 'Open in Flex', href: patFlex + '/#/pats/details/' + patNum, external: true, flex: true, id: 'flex' });
    return out;
  }
  var patMenu = null, patScrim = null;
  function patientMenu(btn, patNum, hasFlex) {
    if (!patMenu) {
      patMenu = el('div', { 'class': 'tdc-menu tdc-patmenu', role: 'menu', 'aria-label': 'Open this patient in', hidden: '' });
      patScrim = el('div', { 'class': 'tdc-more-scrim tdc-patmenu-scrim', hidden: '' });
      document.body.appendChild(patScrim); document.body.appendChild(patMenu);
      patScrim.addEventListener('click', closeMenus);
    }
    patMenu.innerHTML = '';
    patMenu.appendChild(el('h3', { text: 'Patient #' + patNum }));
    patientItems(patNum, hasFlex).forEach(function (it) {
      var a = el('a', { href: it.href, role: 'menuitem' }, [
        it.flex ? el('img', { src: '/shared/flex-mark.png', alt: '', width: '22', height: '22', 'class': 'tdc-patmenu-flex' }) : el('span', { 'class': 'tdc-swatch', 'data-module': it.id, 'aria-hidden': 'true', html: icon(it.icon) }),
        it.text
      ]);
      if (it.external) { a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', it.text + ' (opens in a new tab)'); }
      patMenu.appendChild(a);
    });
    if (!isPhone()) {
      var r = btn.getBoundingClientRect();
      patMenu.style.top = Math.round(Math.min(r.bottom + 6, window.innerHeight - 12 - Math.min(patMenu.scrollHeight || 260, window.innerHeight * 0.7))) + 'px';
      patMenu.style.left = Math.round(Math.max(12, Math.min(r.right - 280, window.innerWidth - 292))) + 'px';
    } else { patMenu.style.top = ''; patMenu.style.left = ''; }
    toggle(btn, patMenu, isPhone() ? patScrim : null);
  }
  function markPatients(root) {
    if (!patLinks.length && !patFlex) return;
    (root || document).querySelectorAll('[data-tdc-patient]:not([data-tdc-pm])').forEach(function (row) {
      var n = String(row.getAttribute('data-tdc-patient') || '');
      row.setAttribute('data-tdc-pm', '1');
      if (!/^\d{1,9}$/.test(n)) return;
      var hasFlex = !!row.querySelector('.tdc-flex');
      if (!patientItems(n, hasFlex).length) return;
      var b = el('button', { type: 'button', 'class': 'tdc-btn tdc-patmenu-btn', 'aria-label': 'More for this patient', title: 'Open in another module', 'aria-haspopup': 'menu', 'aria-expanded': 'false', text: '⋯' });
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); patientMenu(b, n, hasFlex); });
      var host = row.querySelector('[data-tdc-pm-here]') || row.querySelector('.tdc-row-act') || (row.tagName === 'TR' ? row.lastElementChild : null) || row;
      host.appendChild(b);
    });
  }
  function watchPatients() {
    markPatients();
    if (!window.MutationObserver) return;
    var queued = false;
    new MutationObserver(function () {
      if (queued) return; queued = true;
      (window.requestAnimationFrame || setTimeout)(function () { queued = false; markPatients(); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  // Date bar (DESIGN §5): picking a date opens it at once; Go stays only without JavaScript.
  function dateBars() {
    document.documentElement.classList.add('tdc-js');
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('.tdc-datebar input[type=date]') || !t.form) return;
      var v = t.value;
      if (!/^(19|20)\d\d-\d\d-\d\d$/.test(v)) return; // a year still being typed
      if ((t.min && v < t.min) || (t.max && v > t.max)) return;
      if (t.form.requestSubmit) t.form.requestSubmit(); else t.form.submit();
    });
  }

  function buildSwitching(nav) {
    var mods = modulesOf(nav);
    try { patientSetup(nav); watchPatients(); } catch (e) { /* never in the way */ }
    var cur = mods.filter(function (m) { return m.id === parts.moduleId; })[0];
    if (cur && cur.id !== 'dashboard') parts.chip.innerHTML = icon(cur.icon);
    rememberPage(mods);
    try { drillBack(mods); } catch (e) { /* never in the way */ }

    // 1. Side rail (Ryan, 2026-12-16 "let's try the siderail"; was a bar under the header): one column down
    // the left, wider than 640px, like Open Dental's module buttons. Icon over a short name, the current
    // module in its accent; Settings at the bottom for people who can open it. Phones keep Switch to….
    var bar = el('nav', { 'class': 'tdc-modbar tdc-rail', 'aria-label': 'Modules' });
    // Ryan, 2026-12-17: the suite's mark sits at the top of the rail (it left the header). It goes Home.
    bar.appendChild(el('a', { 'class': 'tdc-rail-brand', href: '/', 'aria-label': (nav.practice || 'Dental Office Suite') + ' — Home' }, [
      el('img', { src: '/shared/suite-mark.png', alt: '' })
    ]));
    var inner = el('div', { 'class': 'tdc-modbar-in' });
    mods.forEach(function (m) {
      var a = pillLink(m, 'tdc-modbar-pill');
      a.title = m.name + (m.alt ? ' (Alt + ' + m.alt + ')' : '');
      inner.appendChild(a);
    });
    bar.appendChild(inner);
    if (nav.settings) {
      var set = el('a', { 'class': 'tdc-modbar-pill tdc-rail-settings', href: '/settings', title: 'Settings' }, [el('span', { 'class': 'tdc-modbar-icon', 'aria-hidden': 'true', html: icon('settings') }), el('span', { 'class': 'tdc-modbar-name', text: 'Settings' })]);
      if (parts.moduleId === 'dashboard' && /^\/settings(\/|$)/.test(location.pathname)) set.setAttribute('aria-current', 'page');
      bar.appendChild(set);
    }
    document.body.insertBefore(bar, document.body.firstChild);
    document.documentElement.classList.add('tdc-railed');

    // 2. Go to… (Ctrl/⌘ + K, or the module name on desktop).
    var scrim = el('div', { 'class': 'tdc-scrim tdc-goto-scrim', hidden: '' });
    var box = el('div', { 'class': 'tdc-dialog tdc-goto', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tdc-goto-t', hidden: '' });
    var input = el('input', { type: 'search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'tdc-goto-list', 'aria-autocomplete': 'list', 'aria-label': 'Find a module, page or patient', placeholder: 'Type a module, page or patient', autocomplete: 'off', spellcheck: 'false' });
    var list = el('ul', { 'class': 'tdc-goto-list', id: 'tdc-goto-list', role: 'listbox', 'aria-label': 'Go to' });
    box.appendChild(el('h2', { id: 'tdc-goto-t', text: 'Go to' }));
    box.appendChild(input);
    box.appendChild(list);
    box.appendChild(el('p', { 'class': 'tdc-goto-keys', html: '<kbd>↑</kbd> <kbd>↓</kbd> choose · <kbd>Enter</kbd> open · <kbd>Esc</kbd> close' }));
    document.body.appendChild(scrim);
    document.body.appendChild(box);
    var items = [], active = 0, opener = null;
    // Patients (DESIGN §5, 2026-12-22): asked from the module named in patients.search, never stored.
    var pat = { q: '', list: [], timer: 0, picked: null, seq: 0 };
    var modById = {}; mods.forEach(function (m) { modById[m.id] = m; });
    var userIcon = { id: 'dashboard', icon: 'user' };
    function askPatients(q) {
      clearTimeout(pat.timer);
      if (!patSearch || q.length < 2 && !/^\d+$/.test(q)) { pat.q = ''; pat.list = []; return; }
      if (q === pat.q) return;
      var seq = ++pat.seq;
      pat.timer = setTimeout(function () {
        getJson(patSearch + '?q=' + encodeURIComponent(q)).then(function (r) {
          if (seq !== pat.seq) return;
          pat.q = q;
          pat.list = (r && Array.isArray(r.patients) ? r.patients : []).filter(function (p) { return p && /^\d{1,9}$/.test(String(p.patNum)); }).slice(0, 10);
          if (!box.hidden && !pat.picked) render(true);
        }).catch(function () { if (seq === pat.seq) { pat.q = q; pat.list = []; } });
      }, 250);
    }
    function patientEntries() {
      if (pat.picked) {
        var p = pat.picked, head = String(p.name || 'Patient') + ' #' + p.patNum;
        var out = patientItems(String(p.patNum), false, true).map(function (it) {
          return { group: head, text: it.text, sub: '', m: modById[it.id] || { id: it.id, icon: it.flex ? 'link' : 'user', external: !!it.external }, href: it.href, ext: !!it.external };
        });
        out.push({ group: head, text: '‹ Back to the search', sub: '', m: userIcon, back: true });
        return out;
      }
      return pat.list.map(function (p) {
        return { group: 'Patients', text: String(p.name || 'Patient'), sub: '#' + p.patNum + (p.born ? ' · born ' + p.born : ''), m: userIcon, patient: p };
      });
    }
    function entries() {
      var out = [];
      mods.forEach(function (m) { out.push({ group: 'Modules', text: m.name, sub: '', m: m, key: m.alt ? 'Alt + ' + m.alt : '' }); });
      mods.forEach(function (m) {
        if (m.nav.length < 2) return;
        m.nav.forEach(function (n) { out.push({ group: 'Pages', text: n.label, sub: m.short, m: m, href: n.href }); });
      });
      if (nav.settings) out.push({ group: 'Pages', text: 'Settings', sub: 'Home', m: mods[0], href: '/settings' });
      var byId = {}; mods.forEach(function (m) { byId[m.id] = m; });
      (ss('recent') || []).filter(function (r) { return byId[r.mod] && r.p !== location.pathname; }).slice(0, 5).forEach(function (r) {
        out.push({ group: 'Recent', text: r.label, sub: byId[r.mod].short, m: byId[r.mod], href: r.p });
      });
      return out;
    }
    function render(keep) {
      var raw = input.value.trim(), q = raw.toLowerCase();
      var was = keep && items[active] ? items[active] : null;
      list.innerHTML = '';
      var seen = {};
      if (!keep && !pat.picked) askPatients(raw);
      items = (pat.picked ? [] : entries()).filter(function (e) {
        if (q && (e.text + ' ' + e.sub).toLowerCase().indexOf(q) < 0) return false;
        // While searching, a page listed twice (Pages and Recent) shows once.
        var k = e.href || e.m.id;
        if (q && seen[k]) return false;
        seen[k] = true; return true;
      }).concat(q || pat.picked ? patientEntries() : []);
      var last = '';
      items.forEach(function (e, i) {
        if (e.group !== last) { list.appendChild(el('li', { 'class': 'tdc-goto-group', role: 'presentation', text: e.group })); last = e.group; }
        var li = el('li', { 'class': 'tdc-goto-item', role: 'option', id: 'tdc-goto-' + i, 'data-module': e.m.id, 'aria-selected': 'false' }, [
          el('span', { 'class': 'tdc-modchip tdc-modchip-sm', 'aria-hidden': 'true', html: icon(e.m.icon) }),
          el('span', { 'class': 'tdc-goto-text', text: e.text + (e.sub ? ' · ' + e.sub : '') })
        ]);
        if (e.key) li.appendChild(el('kbd', { text: e.key }));
        li.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
        li.addEventListener('click', function () { open(i); });
        list.appendChild(li);
      });
      if (!items.length) list.appendChild(el('li', { 'class': 'tdc-goto-none', role: 'presentation', text: patSearch && q.length >= 2 && pat.q !== raw ? 'Looking…' : 'Nothing matches.' }));
      setActive(was ? Math.max(0, items.indexOf(was)) : 0);
    }
    function setActive(i) {
      if (!items.length) { input.removeAttribute('aria-activedescendant'); return; }
      active = (i + items.length) % items.length;
      list.querySelectorAll('[role=option]').forEach(function (o) { o.setAttribute('aria-selected', String(o.id === 'tdc-goto-' + active)); });
      input.setAttribute('aria-activedescendant', 'tdc-goto-' + active);
      var o = document.getElementById('tdc-goto-' + active);
      if (o && o.scrollIntoView) o.scrollIntoView({ block: 'nearest' });
    }
    function open(i) {
      var e = items[i]; if (!e) return;
      if (e.patient) { pat.picked = e.patient; render(); input.focus(); return; }
      if (e.back) { pat.picked = null; render(); input.focus(); return; }
      if (e.ext) { close(false); window.open(e.href, '_blank', 'noopener'); return; }
      var href = e.href || hrefOf(e.m);
      if (e.m.external) { close(false); window.open(href, '_blank', 'noopener'); return; }
      // Leave the dialog up while the next page loads (bug check, 2026-12-22): closing it first made
      // tdc-shared.js take its Back entry off the history, and that cancelled the page just picked.
      location.href = href;
    }
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) close(false); });
    function show() {
      closeMenus();
      opener = document.activeElement;
      input.value = '';
      pat.picked = null; pat.q = ''; pat.list = [];
      render();
      scrim.hidden = false; box.hidden = false;
      parts.sw.setAttribute('aria-expanded', 'true');
      input.focus();
    }
    function close(refocus) {
      if (box.hidden) return;
      scrim.hidden = true; box.hidden = true;
      parts.sw.setAttribute('aria-expanded', 'false');
      if (refocus !== false && opener && opener.focus) opener.focus();
    }
    input.addEventListener('input', function () { pat.picked = null; render(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); open(active); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab') { e.preventDefault(); } // focus stays in the dialog
    });
    scrim.addEventListener('click', function () { close(); });

    // 3. Phones: "Switch to…" sheet.
    var sScrim = el('div', { 'class': 'tdc-more-scrim tdc-modsheet-scrim', hidden: '' });
    var sheet = el('div', { 'class': 'tdc-modsheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tdc-modsheet-t', hidden: '' });
    sheet.appendChild(el('h2', { id: 'tdc-modsheet-t', text: 'Switch to…' }));
    if (patSearch) {
      var findP = withIcon(el('button', { type: 'button', 'class': 'tdc-btn tdc-modsheet-find' }, ['Find a patient']), 'search');
      findP.addEventListener('click', function () { closeMenus(); show(); });
      sheet.appendChild(findP);
    }
    var grid = el('div', { 'class': 'tdc-modsheet-grid' });
    mods.forEach(function (m) { grid.appendChild(pillLink(m, 'tdc-modsheet-tile')); });
    sheet.appendChild(grid);
    document.body.appendChild(sScrim);
    document.body.appendChild(sheet);
    sScrim.addEventListener('click', closeMenus);

    parts.sw.setAttribute('aria-label', parts.title.textContent + ', switch module');
    parts.sw.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isPhone()) toggle(parts.sw, sheet, sScrim); else show();
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (box.hidden) show(); else close();
        return;
      }
      if (e.key === 'Escape' && !box.hidden) { close(); return; }
      // Alt + 1 … 9, in the bar's order; never while typing in a field.
      var d = /^Digit([1-9])$/.exec(e.code || '');
      if (e.altKey && !e.ctrlKey && !e.metaKey && d && !typing(e.target) && box.hidden) {
        var m = mods.filter(function (x) { return x.alt === Number(d[1]); })[0];
        if (m) { e.preventDefault(); goTo(m); }
      }
    });

    // Counts on the other modules' pills (their red or amber tile).
    getJson('/api/counts').then(function (r) {
      document.querySelectorAll('.tdc-modbar-pill, .tdc-modsheet-tile').forEach(function (a) {
        var b = countBadge(a.getAttribute('data-module'), r.counts);
        if (b) {
          a.appendChild(b);
          a.setAttribute('aria-label', a.textContent.replace(b.textContent, '').trim() + ', ' + b.textContent + (b.getAttribute('data-status') === 'alert' ? ' need attention' : ' to check'));
        }
      });
    }).catch(function () {});
    parts.goto = { show: show, close: close };
  }

  // ---------- Phone: bottom tab bar + More sheet ----------
  // The three modules each role reaches for most; the office order fills any gap.
  var ROLE_TABS = {
    front: ['daysheet', 'finder', 'insurance'], doctor: ['daysheet', 'planner', 'notes'], hygiene: ['daysheet', 'notes', 'planner'],
    assistant: ['daysheet', 'lab', 'notes'], admin: ['daysheet', 'finder', 'numbers'], owner: ['daysheet', 'numbers', 'planner'],
  };
  function tabbarMods(me, mods) {
    var want = [];
    ['doctor', 'hygiene', 'assistant', 'front', 'admin', 'owner'].forEach(function (r) {
      if ((me.roles || []).indexOf(r) >= 0) (ROLE_TABS[r] || []).forEach(function (id) { if (want.indexOf(id) < 0) want.push(id); });
    });
    var byId = {}; mods.forEach(function (m) { byId[m.id] = m; });
    var pick = want.filter(function (id) { return byId[id] && !byId[id].external; });
    mods.forEach(function (m) { if (pick.indexOf(m.id) < 0 && m.id !== 'dashboard' && !m.external) pick.push(m.id); });
    return [byId.dashboard].concat(pick.slice(0, 3).map(function (id) { return byId[id]; }));
  }
  function buildMore(me, nav) {
    var scrim = el('div', { 'class': 'tdc-more-scrim', hidden: '' });
    var sheet = el('div', { 'class': 'tdc-more-sheet', role: 'dialog', 'aria-label': 'More', hidden: '' });
    var actionsSlot = el('div', { 'class': 'tdc-more-actions' });
    sheet.appendChild(actionsSlot);
    // Apps first (Ryan, 2026-12-13): every module this person can open, in the office order.
    var mods = modulesOf(nav);
    if (mods.length > 1) {
      var apps = el('div', { 'class': 'tdc-more-list tdc-more-apps' });
      apps.appendChild(el('h3', { text: 'Apps' }));
      mods.forEach(function (m) {
        var a = withIcon(el('a', { href: hrefOf(m), 'data-module': m.id }, [m.name]), m.icon);
        if (m.external) { a.target = '_blank'; a.rel = 'noopener'; }
        if (m.id === parts.moduleId) a.setAttribute('aria-current', 'page');
        apps.appendChild(a);
      });
      sheet.appendChild(apps);
    }
    if ((nav.links || []).some(function (l) { return ORDER.indexOf(l.id) < 0; })) {
      var others = el('div', { 'class': 'tdc-more-list' });
      others.appendChild(el('h3', { text: 'Other apps' }));
      nav.links.filter(function (l) { return ORDER.indexOf(l.id) < 0; }).forEach(function (l) {
        others.appendChild(withIcon(el('a', { href: l.url, target: '_blank', rel: 'noopener' }, [l.name]), l.icon));
      });
      sheet.appendChild(others);
    }
    var acct = el('div', { 'class': 'tdc-more-list' });
    acct.appendChild(el('h3', { text: me.name }));
    acct.appendChild(withIcon(el('a', { href: '/account' }, ['My account']), 'user'));
    if (nav.settings) acct.appendChild(withIcon(el('a', { href: '/settings' }, ['Settings']), 'settings'));
    var t = el('button', { type: 'button', 'data-tdc-theme-btn': '' });
    t.addEventListener('click', toggleTheme);
    acct.appendChild(t);
    acct.appendChild(soundBtn());
    if (nav.canLock) acct.appendChild(postForm('/lock', 'Lock', 'lock', '', true));
    if (nav.ownerUnlocked) acct.appendChild(postForm('/auth/relock', 'Lock owner numbers', 'lock', '', true)); // #441
    acct.appendChild(postForm('/logout', 'Log out', 'logout'));
    sheet.appendChild(acct);
    document.body.appendChild(scrim);
    document.body.appendChild(sheet);
    scrim.addEventListener('click', closeMenus);
    parts.sheet = sheet; parts.sheetActions = actionsSlot;

    // The bottom bar on phones is the same on every page (Ryan, 2026-12-20): Home and the three
    // modules this person's role uses most, then More. Status tiles stay on the page.
    var bar;
    {
      bar = el('nav', { 'class': 'tdc-stats tdc-tabbar-only', 'aria-label': 'Apps' });
      tabbarMods(me, mods).forEach(function (m) {
        var t = el('a', { 'class': 'tdc-stat', 'data-status': 'accent', href: hrefOf(m), 'data-module': m.id }, [el('span', { 'class': 'tdc-stat-count' }), el('span', { 'class': 'tdc-stat-label', text: m.short })]);
        withIcon(t, m.icon);
        if (m.external) { t.target = '_blank'; t.rel = 'noopener'; }
        if (m.id === 'dashboard' ? location.pathname === '/' : m.id === parts.moduleId) t.setAttribute('aria-current', 'page');
        bar.appendChild(t);
      });
      document.body.appendChild(bar);
    }
    var more = el('button', { type: 'button', 'class': 'tdc-stat tdc-stat-more', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, [el('span', { 'class': 'tdc-stat-count' }), el('span', { 'class': 'tdc-stat-label', text: 'More' })]);
    // DESIGN.md §5 (#180): in a tablist, More is a tab too.
    if (bar.getAttribute('role') === 'tablist') { more.setAttribute('role', 'tab'); more.setAttribute('aria-selected', 'false'); }
    withIcon(more, 'menu');
    bar.appendChild(more);
    more.addEventListener('click', function (e) { e.stopPropagation(); toggle(more, sheet, scrim); });
    parts.userBtn.addEventListener('click', function (e) { e.stopPropagation(); toggle(parts.userBtn, sheet, scrim); });
  }

  // Search rows: add a "Filters" button for phones when there are dropdowns or a Group by switch (#453).
  function prepareFind() {
    document.querySelectorAll('.tdc-find').forEach(function (f) {
      if (!f.querySelector('select, .tdc-seg, .tdc-groupby') || f.querySelector('.tdc-filters-btn')) return;
      var b = el('button', { type: 'button', 'class': 'tdc-filters-btn', 'aria-expanded': 'false', text: 'Filters' });
      b.addEventListener('click', function () {
        var open = f.classList.toggle('tdc-open');
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      var search = f.querySelector('input[type="search"], .tdc-search');
      if (search && search.nextSibling) f.insertBefore(b, search.nextSibling); else f.appendChild(b);
    });
  }

  // Move page pieces to where they belong for this screen size.
  var placeholders = [];
  function remember(node) {
    if (!node || node.__tdcHome) return;
    var mark = document.createComment('tdc-place');
    node.parentNode.insertBefore(mark, node);
    node.__tdcHome = mark;
    placeholders.push(node);
  }
  function putBack(node) { if (node && node.__tdcHome && node.__tdcHome.parentNode) node.__tdcHome.parentNode.insertBefore(node, node.__tdcHome.nextSibling); }
  function place() {
    var actions = document.querySelector('main .tdc-actions, .tdc-hrow2 .tdc-actions, .tdc-more-actions .tdc-actions');
    var head = document.querySelector('.tdc-pagehead');
    var find = document.querySelector('.tdc-find');
    [actions, head, find].forEach(remember);
    if (actions) parts.row2.appendChild(actions);
    parts.tabs.hidden = !parts.row2.querySelector('.tdc-actions');
    fitActions();
    if (isPhone()) {
      if (head) parts.phoneBox.appendChild(head);
      if (find) parts.phoneBox.appendChild(find);
    } else {
      putBack(head); putBack(find);
    }
    closeMenus();
  }

  // ---------- Group headings (DESIGN.md §5, built by tdc-shared.css/.js) ----------
  // Pages may write <h3 class="tdc-group">Name <span class="tdc-count">3</span></h3> (v0.1 style)
  // or the suite markup <h3 class="tdc-gh"><span>Name</span><span class="tdc-gcount">3</span></h3>.
  // Both end up as the suite heading: above its card, with a fold arrow.
  function groupHeadings() {
    document.querySelectorAll('.tdc-group:not(.tdc-gh)').forEach(function (h) {
      var count = h.querySelector(':scope > .tdc-count');
      if (count) count.classList.add('tdc-gcount');
      // The name must be the heading's first element: wrap loose text in a <span>.
      if (!h.firstElementChild || h.firstChild !== h.firstElementChild || h.firstElementChild === count) {
        var name = document.createElement('span');
        while (h.firstChild && h.firstChild !== count) name.appendChild(h.firstChild);
        h.insertBefore(name, h.firstChild);
      }
      h.classList.add('tdc-gh');
    });
  }

  // The suite's shared script (DESIGN.md §9): fold arrows on group headings.
  // Loaded once by the shell, so module pages don't have to include it.
  function loadSharedScript() {
    if (document.querySelector('script[src="/shared/tdc-shared.js"]')) return;
    var sc = document.createElement('script');
    sc.src = '/shared/tdc-shared.js';
    sc.defer = true;
    document.head.appendChild(sc);
  }

  // ---------- Toasts (DESIGN.md §11) ----------
  // TDC.toast('Saved') or TDC.toast('Marked done', { action: 'Undo', onAction: fn, ms: 5000 })
  function toast(text, opts) {
    opts = opts || {};
    var old = document.querySelector('.tdc-toast');
    if (old) old.remove();
    var t = el('div', { 'class': 'tdc-toast', role: 'status', 'aria-live': 'polite' }, [el('span', { text: text })]);
    if (opts.action) {
      var b = el('button', { type: 'button', text: opts.action });
      b.addEventListener('click', function () { t.remove(); if (opts.onAction) opts.onAction(); });
      t.appendChild(b);
    }
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, opts.ms || 4000);
    return t;
  }

  // ---------- (i) info button on page banners (DESIGN.md §5) ----------
  // <header class="tdc-pagehead"><h2>Title</h2> <span class="tdc-count">…</span>
  //   <p class="tdc-help">One line of help.</p></header>
  // The help line starts hidden; the (i) button after the title shows it.
  var infoCount = 0;
  function infoButtons() {
    document.querySelectorAll('.tdc-pagehead').forEach(function (head) {
      var help = head.querySelector('.tdc-help') || head.querySelector(':scope > p');
      var title = head.querySelector('h1, h2, h3');
      if (!help || !title || head.querySelector('.tdc-info')) return;
      help.classList.add('tdc-help');
      if (!help.id) help.id = 'tdc-help-' + (++infoCount);
      help.hidden = true;
      var b = el('button', { type: 'button', 'class': 'tdc-info', 'aria-label': 'About this page', 'aria-expanded': 'false', 'aria-controls': help.id, text: 'i' });
      b.addEventListener('click', function () {
        var open = help.hidden;
        help.hidden = !open;
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        // Phones (#638): the page's mark key folds behind this (i) and opens with the help.
        document.documentElement.classList.toggle('tdc-key-open', open);
      });
      title.insertAdjacentElement('afterend', b);
      if (document.querySelector('.tdc-markkey')) document.documentElement.classList.add('tdc-key-folds');
    });
  }

  // (i) buttons inside a page (Ryan, 2026-12-13): <button class="tdc-info" data-tdc-toggle
  // aria-controls="x"> shows or hides the help box #x. One listener for every page.
  // On/off switches that open a confirm dialog (data-opens="dialog id"): inside a <summary>
  // the click must not also open or close the card.
  document.addEventListener('click', function (e) {
    var sw = e.target.closest && e.target.closest('.tdc-switch[data-opens]');
    if (!sw || sw.disabled) return;
    e.preventDefault();
    var d = document.getElementById(sw.getAttribute('data-opens'));
    if (d && d.showPopover) d.showPopover();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tdc-toggle][aria-controls]');
    if (!b) return;
    var box = document.getElementById(b.getAttribute('aria-controls'));
    if (!box) return;
    if (b.tagName === 'SPAN') e.preventDefault(); // inside a label: don't also jump to the input
    box.hidden = !box.hidden;
    b.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
  });

  // Field hints on Settings pages (Ryan, 2026-12-13): each hint hides behind a small (i) next to
  // its label, so forms read as just their labels.
  var hintCount = 0;
  function hintButtons() {
    if (!document.querySelector('.tdc-settings-here')) return;
    document.querySelectorAll('label > .tdc-hint').forEach(function (h) {
      if (h.getAttribute('data-tdc-hint')) return;
      h.setAttribute('data-tdc-hint', '1');
      if (!h.id) h.id = 'tdc-hint-' + (++hintCount);
      h.hidden = true;
      h.classList.add('tdc-hint-box');
      // A <span role="button">, not a <button>: a button inside a <label> would take the label away
      // from its input.
      var b = el('span', { role: 'button', tabindex: '0', 'class': 'tdc-info tdc-info-sm', 'data-tdc-toggle': '', 'aria-label': 'Help', 'aria-expanded': 'false', 'aria-controls': h.id, text: 'i' });
      // Keep the (i) on the label's first line: wrap the label's own words and the (i) together.
      var line = el('span', { 'class': 'tdc-label-line' });
      var lab = h.parentNode;
      while (lab.firstChild && lab.firstChild !== h) line.appendChild(lab.firstChild);
      line.appendChild(b);
      lab.insertBefore(line, h);
    });
  }

  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('span[data-tdc-toggle]')) { e.preventDefault(); e.target.click(); }
  });

  // ---------- Page colour (DESIGN.md §2) ----------
  // The header line and page banner follow the page: the selected status tile,
  // else the header button marked aria-current, else the app's accent. A module
  // that sets data-page-status or data-page-kind on <body> itself is left alone.
  var STATUS_PAGE = { alert: 'alert', 911: 'alert', warn: 'warn', low: 'warn', ok: 'ok', 'new': 'new', info: 'info' };
  var explicitPage = document.body && (document.body.hasAttribute('data-page-status') || document.body.hasAttribute('data-page-kind'));
  function pageColour() {
    if (explicitPage) return;
    var b = document.body;
    // DESIGN.md §5 (#180): tiles are <button aria-pressed>, or role="tab" with aria-selected.
    var tile = document.querySelector('.tdc-stats:not(.tdc-tabbar-only) .tdc-stat[aria-pressed="true"], .tdc-stats:not(.tdc-tabbar-only) .tdc-stat[aria-selected="true"], .tdc-stats:not(.tdc-tabbar-only) .tdc-stat[aria-current="page"]');
    var btn = document.querySelector('.tdc-actions .tdc-hbtn[aria-current="page"]');
    var status = tile ? STATUS_PAGE[tile.getAttribute('data-status')] : null;
    var kind = !tile && btn ? (btn.getAttribute('data-kind') || 'list') : null;
    if (kind === 'new') kind = null; // "+ New" pages use the accent
    if (status) b.setAttribute('data-page-status', status); else b.removeAttribute('data-page-status');
    if (kind) b.setAttribute('data-page-kind', kind); else b.removeAttribute('data-page-kind');
  }
  function watchPageColour() {
    pageColour();
    if (explicitPage || !window.MutationObserver) return;
    new MutationObserver(pageColour).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-selected', 'aria-current'] });
  }

  // ---------- Keep the login alive while someone is using the page ----------
  var lastBeat = Date.now();
  function activity() {
    if (Date.now() - lastBeat < 60000) return;
    lastBeat = Date.now();
    fetch('/api/activity', { method: 'POST', credentials: 'same-origin' }).catch(function () {});
  }
  function watchSession() {
    setInterval(function () {
      bg('/api/session').then(function (r) { return r.json(); }).then(function (s) {
        if (s.state === 'locked') goLock();
        else if (s.state !== 'ok') goLogin();
      }).catch(function () {});
    }, 30000);
  }


  // ---------- Drag to reorder (Ryan, 2026-12-15; DESIGN.md "Reordering") ----------
  // Anything that can be put in order is dragged by its grip (⠿), never moved with arrow buttons.
  // Markup: a list with data-tdc-sortable; each item has data-tdc-sort="<id>" and a
  // <button type="button" class="tdc-grip" aria-label="Drag to reorder …"> inside. Works with a
  // mouse or a finger (pointer events), and from the keyboard: focus the grip, ↑ / ↓ to move.
  // When the order changes the list fires "tdc-sorted" (detail.order: the ids in order); if the list
  // has data-tdc-sort-form="<form id>", that form's "order" field is filled and the form is sent.
  var GRIP_SVG = '<svg viewBox="0 0 14 18" aria-hidden="true" fill="currentColor"><circle cx="4" cy="3" r="1.6"/><circle cx="10" cy="3" r="1.6"/><circle cx="4" cy="9" r="1.6"/><circle cx="10" cy="9" r="1.6"/><circle cx="4" cy="15" r="1.6"/><circle cx="10" cy="15" r="1.6"/></svg>';
  function sortItems(list) {
    return Array.prototype.filter.call(list.children, function (c) { return c.hasAttribute('data-tdc-sort') && !c.hidden; });
  }
  function sortOrder(list) { return sortItems(list).map(function (c) { return c.getAttribute('data-tdc-sort'); }); }
  function sortCommit(list, before) {
    var order = sortOrder(list);
    if (order.join('\n') === before.join('\n')) return;
    list.dispatchEvent(new CustomEvent('tdc-sorted', { bubbles: true, detail: { order: order } }));
    var fid = list.getAttribute('data-tdc-sort-form');
    var form = fid && document.getElementById(fid);
    if (form) {
      var f = form.querySelector('input[name="order"]');
      if (!f) { f = document.createElement('input'); f.type = 'hidden'; f.name = 'order'; form.appendChild(f); }
      f.value = order.join(',');
      if (form.requestSubmit) form.requestSubmit(); else form.submit();
    }
  }
  function sortable(list) {
    if (!list) return;
    // Grips added later (tiles drawn by a script) get their dots on the next call.
    Array.prototype.forEach.call(list.querySelectorAll('.tdc-grip'), function (g) { if (!g.innerHTML.trim()) g.innerHTML = GRIP_SVG; });
    if (list.__tdcSortable) return;
    list.__tdcSortable = true;
    var drag = null;
    list.addEventListener('pointerdown', function (e) {
      var grip = e.target.closest && e.target.closest('.tdc-grip');
      if (!grip || !list.contains(grip) || e.button > 0) return;
      var item = grip.closest('[data-tdc-sort]');
      if (!item || item.parentNode !== list) return;
      e.preventDefault();
      drag = { item: item, before: sortOrder(list), id: e.pointerId };
      try { grip.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ }
      item.classList.add('is-dragging');
      list.classList.add('is-sorting');
    });
    list.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault();
      var items = sortItems(list);
      var from = items.indexOf(drag.item);
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it === drag.item) continue;
        var r = it.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) continue;
        // Moving down (or right in a grid): go after the one under the finger; moving up: before it.
        if (i > from) list.insertBefore(drag.item, it.nextSibling); else list.insertBefore(drag.item, it);
        break;
      }
      // Keep scrolling when dragging near the top or bottom of the screen.
      if (e.clientY < 60) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12);
    });
    function end(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var d = drag; drag = null;
      d.item.classList.remove('is-dragging');
      list.classList.remove('is-sorting');
      sortCommit(list, d.before);
    }
    list.addEventListener('pointerup', end);
    list.addEventListener('pointercancel', end);
    // Keyboard: ↑ / ↓ (← / → too) on a grip moves its item; the new order is saved when the grip
    // loses focus or after a short pause, so several moves make one save.
    var kb = null;
    function kbDone() { if (!kb) return; clearTimeout(kb.t); var b = kb.before; kb = null; sortCommit(list, b); }
    list.addEventListener('keydown', function (e) {
      var grip = e.target.closest && e.target.closest('.tdc-grip');
      if (!grip || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.key) < 0) return;
      var item = grip.closest('[data-tdc-sort]');
      var items = sortItems(list);
      var i = items.indexOf(item);
      var j = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : i + 1;
      e.preventDefault();
      if (i < 0 || j < 0 || j >= items.length) return;
      if (!kb) kb = { before: sortOrder(list) };
      kb.moving = true; // moving a focused item blurs it; that isn't leaving the list
      if (j > i) list.insertBefore(item, items[j].nextSibling); else list.insertBefore(item, items[j]);
      grip.focus();
      kb.moving = false;
      var live = document.getElementById('tdc-sort-live');
      if (!live) { live = el('div', { id: 'tdc-sort-live', 'class': 'tdc-visually-hidden', 'aria-live': 'polite' }); document.body.appendChild(live); }
      live.textContent = 'Moved to ' + (j + 1) + ' of ' + items.length + '.';
      clearTimeout(kb.t);
      kb.t = setTimeout(kbDone, 1500);
    });
    list.addEventListener('focusout', function (e) { if (kb && !kb.moving && e.target.closest && e.target.closest('.tdc-grip')) kbDone(); });
  }
  // Settings back button (Ryan, 2026-12-16): "‹ Back" goes back to the Settings page you came from
  // (a tab, Settings home, an app's Settings), or to its own link (Settings home) when you came from
  // somewhere else. Pages keep their <a class="tdc-back" href="/settings">, so it works without script.
  function backButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('.tdc-pagehead .tdc-back'), function (a) {
      a.textContent = '‹ Back';
      a.setAttribute('aria-label', 'Back');
      a.addEventListener('click', function (e) {
        var ref = '';
        try { ref = document.referrer ? new URL(document.referrer) : ''; } catch (x) { ref = ''; }
        if (!ref || ref.origin !== location.origin || ref.pathname === location.pathname) return;
        if (!/^\/settings(\/|$)|^\/m\/[a-z0-9-]+\/settings(\/|$)/.test(ref.pathname)) return;
        if (window.history.length < 2) return;
        e.preventDefault();
        window.history.back();
      });
    });
  }
  // Owner unlock (CONTRACT §3, #441; Ryan 2026-12-17): a page's [data-tdc-unlock] button opens a small pop-up
  // for the owner's own login password; right → owner numbers show for 15 minutes (the page reloads).
  function ownerUnlock() {
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-tdc-unlock]') : null;
      if (!b) return;
      e.preventDefault();
      var dlg = document.getElementById('tdc-unlock-dlg');
      if (!dlg) {
        dlg = el('dialog', { 'class': 'tdc-dialog tdc-unlock-dlg', id: 'tdc-unlock-dlg', 'aria-labelledby': 'tdc-unlock-h' });
        var form = el('form', { 'class': 'tdc-form', method: 'dialog' });
        var input = el('input', { type: 'password', name: 'password', id: 'tdc-unlock-pw', autocomplete: 'current-password', required: 'required' });
        var msg = el('p', { 'class': 'tdc-unlock-msg', role: 'alert' });
        var show = el('button', { 'class': 'tdc-btn tdc-btn-primary', type: 'submit', text: 'Show' });
        var cancel = el('button', { 'class': 'tdc-btn', type: 'button', text: 'Cancel' });
        form.appendChild(el('h2', { id: 'tdc-unlock-h', text: 'Show owner numbers' }));
        form.appendChild(el('p', { 'class': 'tdc-muted', text: 'Type your password. They stay shown for 15 minutes, until you lock or log out.' }));
        form.appendChild(el('label', { 'for': 'tdc-unlock-pw', text: 'Password' }));
        form.appendChild(input);
        form.appendChild(msg);
        form.appendChild(el('div', { 'class': 'tdc-actions' }, [show, cancel]));
        dlg.appendChild(form);
        document.body.appendChild(dlg);
        cancel.addEventListener('click', function () { dlg.close(); });
        form.addEventListener('submit', function (ev) {
          ev.preventDefault();
          msg.textContent = '';
          show.disabled = true;
          fetch('/auth/unlock', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=' + encodeURIComponent(input.value) })
            .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
            .then(function (j) {
              show.disabled = false;
              if (j && j.ok) { input.value = ''; dlg.close(); location.reload(); return; }
              input.value = '';
              msg.textContent = (j && j.error) || 'That didn\'t work. Please try again.';
              try { celebrate(dlg, 'bonk'); } catch (x) { /* no sound */ }
              input.focus();
            }, function () { show.disabled = false; msg.textContent = 'The Dashboard didn\'t answer. Please try again.'; });
        });
      }
      passwordShow();
      dlg.querySelector('.tdc-unlock-msg').textContent = '';
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
      dlg.querySelector('input').focus();
    });
  }

  // Show / Hide on every password box (Ryan, 2026-12-17 "have a button on new password to see what you've
  // typed"). Works on every page, login included. Shows only this box, only until hidden or the form is sent.
  function passwordShow() {
    Array.prototype.forEach.call(document.querySelectorAll('input[type="password"]:not([data-tdc-noshow])'), function (inp) {
      if (inp.parentNode && inp.parentNode.classList && inp.parentNode.classList.contains('tdc-pwwrap')) return;
      if (inp.name === 'pin' || /pin/i.test(inp.getAttribute('inputmode') || '') || inp.getAttribute('inputmode') === 'numeric') return;
      var wrap = el('span', { 'class': 'tdc-pwwrap' });
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
      var b = el('button', { 'class': 'tdc-pwshow', type: 'button', text: 'Show', 'aria-pressed': 'false', 'aria-label': 'Show password' });
      wrap.appendChild(b);
      b.addEventListener('click', function () {
        var showing = inp.type === 'text';
        inp.type = showing ? 'password' : 'text';
        b.textContent = showing ? 'Show' : 'Hide';
        b.setAttribute('aria-pressed', showing ? 'false' : 'true');
        b.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        inp.focus();
      });
      if (inp.form) inp.form.addEventListener('submit', function () { inp.type = 'password'; });
    });
  }

  function sortables() { Array.prototype.forEach.call(document.querySelectorAll('[data-tdc-sortable]'), sortable); }

  var resolveReady, rejectReady;
  window.TDC = {
    icon: icon,
    getJson: getJson,
    hydrateIcons: hydrateIcons,
    infoButtons: infoButtons,
    toast: toast,
    sound: sound,
    soundOn: soundOn,
    celebrate: celebrate,
    sortable: sortable,
    ready: new Promise(function (res, rej) { resolveReady = res; rejectReady = rej; })
  };
  window.TDC.ready.catch(function () {});

  // ---------- Pages that are waiting on something refresh by themselves (Ryan, 2026-12-02) ----------
  // A page marks what it's waiting for with data-tdc-pending (the gateway taking keys, an update
  // running, a module getting its gateway key, a test…). While anything is marked, the page
  // reloads every few seconds, but never while someone is typing, has changed a field or has a
  // box open, and only once the server answers (an update may be restarting it).
  // Every 4 s for 2 minutes, then every 15 s; it stops after 15 minutes.
  var edited = false;
  function busy() {
    var a = document.activeElement;
    if (edited || document.hidden || openMenu) return true;
    if (a && a !== document.body && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return true;
    try { if (document.querySelector(':popover-open')) return true; } catch (e) { /* older browsers */ }
    return !!document.querySelector('.tdc-goto:not([hidden]), .tdc-modsheet:not([hidden]), dialog[open]');
  }
  function autoRefresh() {
    var key = 'tdc:wait:' + location.pathname;
    if (!document.querySelector('[data-tdc-pending]')) { try { sessionStorage.removeItem(key); } catch (e) { /* none */ } return; }
    var started = Date.now();
    try { started = Number(sessionStorage.getItem(key)) || Date.now(); sessionStorage.setItem(key, String(started)); } catch (e) { /* none */ }
    var waited = Date.now() - started;
    if (waited > 15 * 60 * 1000) return;
    var main = document.querySelector('.tdc-main');
    if (main && !main.querySelector('.tdc-autorefresh')) {
      var note = el('p', { 'class': 'tdc-muted tdc-autorefresh', text: 'This page updates by itself until it\'s done.' });
      var head = main.querySelector('.tdc-pagehead');
      var after = main.querySelector('.tdc-msg') || head;
      if (after && after.parentNode === main) main.insertBefore(note, after.nextSibling); else main.insertBefore(note, main.firstChild);
    }
    document.addEventListener('input', function (e) { if (e.target && e.target.form) edited = true; }, true);
    function tick() {
      if (busy()) { setTimeout(tick, 3000); return; }
      fetch('/health', { cache: 'no-store', credentials: 'same-origin' })
        .then(function (r) { if (r.ok) location.reload(); else setTimeout(tick, 5000); })
        .catch(function () { setTimeout(tick, 5000); });
    }
    setTimeout(tick, waited < 2 * 60 * 1000 ? 4000 : 15000);
  }

  // A button that was pressed shows it's working (a test can take a few seconds), and a
  // second press doesn't send the form twice.
  function busyForms() {
    document.addEventListener('submit', function (e) {
      var f = e.target;
      if (!f || String(f.method).toLowerCase() !== 'post' || e.defaultPrevented) return;
      if (f.__tdcSent) { e.preventDefault(); return; }
      f.__tdcSent = true;
      var b = e.submitter || f.querySelector('button[type=submit], button:not([type])');
      setTimeout(function () {
        if (!b) return;
        b.__tdcHtml = b.innerHTML;
        b.setAttribute('aria-busy', 'true');
        b.classList.add('tdc-working');
        b.textContent = 'Working…';
      }, 0);
      // If the page stays (a download, or the browser kept it), let the form be used again.
      setTimeout(function () { f.__tdcSent = false; idle(b); }, 15000);
    });
    function idle(b) {
      if (!b || b.__tdcHtml === undefined) return;
      b.innerHTML = b.__tdcHtml; delete b.__tdcHtml;
      b.removeAttribute('aria-busy'); b.classList.remove('tdc-working');
    }
    // Back/forward cache: a page shown again must not keep "Working…".
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      document.querySelectorAll('.tdc-working').forEach(idle);
      document.querySelectorAll('form').forEach(function (f) { f.__tdcSent = false; });
    });
  }

  // One line (#103): page buttons that don't fit go into More ▾, in order; the current page's
  // button always stays out. Phones keep the More sheet instead.
  var fitQueued = false;
  function fitActions() {
    if (!parts || !parts.pageMore) return;
    var actions = parts.row2.querySelector('.tdc-actions') || parts.sheetActions && parts.sheetActions.querySelector('.tdc-actions');
    var menu = parts.pageMoreMenu;
    if (actions) {
      if (!actions.__tdcAll) actions.__tdcAll = Array.prototype.slice.call(actions.children);
      actions.__tdcAll.forEach(function (n) { actions.appendChild(n); });
    }
    menu.textContent = '';
    parts.pageMore.hidden = true;
    if (openMenu && openMenu.panel === menu) closeMenus();
    if (!actions || isPhone() || !actions.__tdcAll.length) return;
    var right = parts.tabsIn;
    var over = function () { return right.scrollWidth > right.clientWidth + 1; };
    if (!over()) return;
    parts.pageMore.hidden = false;
    var movable = actions.__tdcAll.filter(function (n) { return !n.matches('[aria-current="page"]') && !n.querySelector('[aria-current="page"]'); });
    for (var i = movable.length - 1; i >= 0 && over(); i--) menu.insertBefore(movable[i], menu.firstChild);
    if (!menu.children.length) parts.pageMore.hidden = true;
  }
  window.addEventListener('resize', function () {
    if (fitQueued) return;
    fitQueued = true;
    (window.requestAnimationFrame || setTimeout)(function () { fitQueued = false; fitActions(); });
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitActions(); });

  // DESIGN.md §5 Page width (Ryan, 2026-12-14): Standard (1600px) or Full width, office-wide from
  // /api/nav. Remembered for the next page so it doesn't jump while /api/nav loads.
  function applyWidth(w) {
    if (w === 'full') document.documentElement.setAttribute('data-tdc-width', 'full');
    else document.documentElement.removeAttribute('data-tdc-width');
    try { localStorage.setItem('tdc-width', w === 'full' ? 'full' : 'standard'); } catch (e) { /* private mode */ }
  }
  try { if (localStorage.getItem('tdc-width') === 'full') document.documentElement.setAttribute('data-tdc-width', 'full'); } catch (e) { /* private mode */ }

  // Phones (Ryan, 2026-12-24): the slim top line slides away while you scroll down and comes back
  // as soon as you scroll up, near the top of the page, or when something in it gets focus. Never
  // while one of its menus is open.
  function phoneBarAutoHide() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(max-width: 640px)'), root = document.documentElement, last = window.scrollY || 0;
    function show() { root.classList.remove('tdc-bar-hidden'); }
    window.addEventListener('scroll', function () {
      var y = window.scrollY || 0, d = y - last;
      if (!mq.matches || y < 120) { show(); last = y; return; }
      if (Math.abs(d) < 8) return;
      var busy = document.querySelector('.tdc-header-in [aria-expanded="true"]') || (document.activeElement && document.activeElement.closest && document.activeElement.closest('.tdc-header-in'));
      if (d > 0 && !busy) root.classList.add('tdc-bar-hidden'); else if (d < 0) show();
      last = y;
    }, { passive: true });
    document.addEventListener('focusin', function (e) { if (e.target && e.target.closest && e.target.closest('.tdc-header-in')) show(); });
    if (mq.addEventListener) mq.addEventListener('change', show);
  }

  function start() {
    hydrateIcons();
    try { pageMoments(); } catch (e) { /* never in the way */ }
    swapLogos();
    infoButtons();
    hintButtons();
    groupHeadings();
    sortables();
    backButtons();
    phoneBarAutoHide();
    ownerUnlock();
    passwordShow();
    loadSharedScript();
    explicitPage = document.body.hasAttribute('data-page-status') || document.body.hasAttribute('data-page-kind');
    watchPageColour();
    if (document.body.getAttribute('data-shell') === 'none') return;
    buildHeader();
    prepareFind();
    busyForms();
    autoRefresh();
    dateBars();
    Promise.all([getJson('/api/me'), getJson('/api/nav')]).then(function (r) {
      // Links to another module (data-tdc-needs="notes") show only when this person can open it.
      document.documentElement.setAttribute('data-tdc-mods', ' ' + (r[1].modules || []).map(function (m) { return m.id; }).join(' ') + ' ');
      fillHeader(r[0], r[1]);
      place();
      if (phoneMq && phoneMq.addEventListener) phoneMq.addEventListener('change', place);
      ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) {
        window.addEventListener(ev, activity, { passive: true });
      });
      watchSession();
      resolveReady({ me: r[0], nav: r[1] });
    }).catch(rejectReady);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
