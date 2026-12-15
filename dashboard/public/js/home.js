/* Dashboard home: one quiet list (DESIGN.md §5 "Home: one quiet list", Ryan 2026-12-15).
 * One start line; one card with one row per tile (icon, title, one detail line, number);
 * red then amber first with a small dot, plain rows after; nothing-to-do tiles folded into
 * one All clear line; Customize my home (drag ⠿ to reorder, Hide), saved with the login. */
(function () {
  'use strict';

  // Suite modules (DESIGN.md §2 accents). Shown under "Coming next" until set up.
  var PLANNED = [
    { id: 'daysheet', name: 'Dental Daysheet', icon: 'calendar' },
    { id: 'finder', name: 'Treatment Finder', icon: 'search' },
    { id: 'numbers', name: 'Practice Numbers', icon: 'chart' },
    { id: 'planner', name: 'Treatment Planner', icon: 'clipboard' },
    { id: 'notes', name: 'Smart Notes', icon: 'note' }
  ];
  var RANK = { alert: 0, warn: 1, normal: 2, down: 3, loading: 4, calm: 5 };

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function iconBox(name) {
    var s = el('span', { 'class': 'tdc-tile-icon' });
    s.innerHTML = window.TDC.icon(name);
    return s;
  }
  function openLink(href, external) {
    var a = el('a', { 'class': 'tdc-tile-open', href: href }, 'Open');
    a.insertAdjacentHTML('beforeend', ' ' + window.TDC.icon(external ? 'link' : 'arrow'));
    a.querySelector('svg').style.width = '16px';
    if (external) { a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', 'Open (new tab)'); }
    return a;
  }
  function head(iconName, name, href, external) {
    var h = el('div', { 'class': 'tdc-tile-head' });
    h.appendChild(iconBox(iconName));
    var n = el(href ? 'a' : 'span', href ? { 'class': 'tdc-tile-name', href: href } : { 'class': 'tdc-tile-name' }, name);
    if (href && external) { n.target = '_blank'; n.rel = 'noopener'; }
    h.appendChild(n);
    if (href) h.appendChild(openLink(href, external));
    return h;
  }

  // CONTRACT §5: value is short, label the words under it. Older tiles send "4 tight spots"
  // with no label: split off the leading number.
  function bigParts(data) {
    var value = String(data.value || '').trim();
    var label = String(data.label || '').trim();
    if (!label) {
      var m = /^([-+]?\$?[\d,.]+%?)\s+(.+)$/.exec(value);
      if (m) { value = m[1]; label = m[2]; }
    }
    return { value: value, label: label };
  }
  function isZero(v) {
    var n = String(v || '').replace(/[$,%\s]/g, '');
    return n !== '' && !isNaN(n) && Number(n) === 0;
  }

  // ---- state ----
  var tiles = [];          // module tiles from /api/tiles, in the office's default order
  var state = {};          // key → { kind, data, t, card }
  var prefs = { order: [], hidden: [] };
  var appAlerts = {};      // standalone app rows that are red
  var editing = false;

  function orderedKeys() {
    var keys = tiles.map(function (t) { return t.key; });
    var mine = prefs.order.filter(function (k) { return keys.indexOf(k) >= 0; });
    return mine.concat(keys.filter(function (k) { return mine.indexOf(k) < 0; }));
  }

  function kindOf(t, data) {
    if (!data) return 'loading';
    if (data === 'down') return 'down';
    if (data.status === 'alert') return 'alert';
    if (data.status === 'warn') return 'warn';
    var b = bigParts(data);
    if ((b.value && isZero(b.value)) || (!b.value && !(data.items || []).length)) return 'calm';
    return 'normal';
  }

  // One row per tile: icon, title, one detail line, number, chevron. The whole row is the link.
  var NEEDS = { alert: 'Needs you today: ', warn: 'Worth a look: ' };
  function rowParts(t, data, kind) {
    var p = { title: t.title, detail: '', value: '', link: '' };
    if (data === 'down') { p.detail = 'Not responding'; return p; }
    if (!data) { p.detail = 'Loading…'; return p; }
    var b = bigParts(data);
    var items = data.items || [];
    p.title = data.title || t.title;
    p.value = b.value;
    p.detail = items.length ? (items[0].text || '') : (b.label || '');
    p.link = data.link || '';
    return p;
  }
  function renderRow(card, t, data, kind) {
    var p = rowParts(t, data, kind);
    card.textContent = '';
    var row = el(p.link && !editing ? 'a' : 'div', p.link && !editing ? { 'class': 'tdc-hrow', href: p.link } : { 'class': 'tdc-hrow' });
    if (kind === 'alert' || kind === 'warn') row.setAttribute('data-kind', kind);
    if (data === 'down') row.setAttribute('data-kind', 'down');
    var ic = el('span', { 'class': 'tdc-hrow-icon' });
    ic.innerHTML = window.TDC.icon(t.icon || 'list');
    row.appendChild(ic);
    var tx = el('span', { 'class': 'tdc-hrow-text' });
    if (NEEDS[kind]) tx.appendChild(el('span', { 'class': 'tdc-visually-hidden' }, NEEDS[kind]));
    tx.appendChild(el('span', { 'class': 'tdc-hrow-title' }, p.title));
    if (p.detail) tx.appendChild(el('span', { 'class': 'tdc-hrow-detail', title: p.detail }, p.detail));
    row.appendChild(tx);
    var dot = el('span', { 'class': 'tdc-hrow-dot', 'aria-hidden': 'true' });
    if (NEEDS[kind]) dot.setAttribute('data-status', kind);
    row.appendChild(dot);
    var v = el('span', { 'class': 'tdc-hrow-value' }, p.value);
    if (NEEDS[kind]) v.setAttribute('data-status', kind);
    row.appendChild(v);
    if (row.tagName === 'A') {
      var ch = el('span', { 'class': 'tdc-hrow-chev', 'aria-hidden': 'true' });
      ch.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
      row.appendChild(ch);
    }
    // "Updated …" only when the tile is late (older than twice its refresh time).
    if (data && data !== 'down' && data.updated) {
      var d = new Date(data.updated);
      if (!isNaN(d) && Date.now() - d.getTime() > 2 * (t.refreshSeconds || 300) * 1000) {
        tx.appendChild(el('span', { 'class': 'tdc-hrow-detail' }, 'Updated ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
      }
    }
    card.appendChild(row);
  }

  function editButtons(card, key) {
    var row = card.querySelector('.tdc-hrow');
    if (!row) return;
    var hidden = prefs.hidden.indexOf(key) >= 0;
    // Drag ⠿ to reorder (Ryan, 2026-12-15): no Move up / Move down buttons.
    var grip = el('button', { type: 'button', 'class': 'tdc-grip', 'aria-label': 'Drag to reorder ' + state[key].t.title + '. Arrow keys move it.', title: 'Drag to reorder' });
    row.insertBefore(grip, row.firstChild);
    var box = el('span', { 'class': 'tdc-tile-edit' });
    var btn = el('button', { type: 'button', 'class': 'tdc-btn', 'aria-label': (hidden ? 'Show' : 'Hide') + ': ' + state[key].t.title }, hidden ? 'Show' : 'Hide');
    btn.addEventListener('click', function () { edit(key, 'hide'); });
    box.appendChild(btn);
    row.appendChild(box);
  }

  function draw() {
    var grid = document.getElementById('tiles');
    var keys = orderedKeys();
    var list = keys.map(function (k) { return state[k]; }).filter(Boolean);
    if (!editing) {
      list = list.filter(function (s) { return prefs.hidden.indexOf(s.t.key) < 0; });
      list.sort(function (a, b) { return (RANK[a.kind] - RANK[b.kind]) || (keys.indexOf(a.t.key) - keys.indexOf(b.t.key)); });
    }
    Object.keys(state).forEach(function (k) {
      var c = state[k].card;
      c.hidden = true;
      if (editing) c.setAttribute('data-tdc-sort', state[k].t.key); else c.removeAttribute('data-tdc-sort');
    });
    if (editing && !grid.__tdcSorted) {
      grid.__tdcSorted = true;
      grid.addEventListener('tdc-sorted', function (e) {
        // Tiles not shown while editing (none today) keep their place after the dragged ones.
        var shown = e.detail.order;
        prefs.order = shown.concat(orderedKeys().filter(function (k) { return shown.indexOf(k) < 0; }));
        save(false);
      });
    }
    grid.classList.toggle('tdc-tiles-sorting', editing);
    var calm = [];
    list.forEach(function (s) {
      if (s.kind === 'calm' && !editing) { calm.push(s); return; }
      renderRow(s.card, s.t, s.data, s.kind);
      s.card.classList.toggle('tdc-tile-hidden', editing && prefs.hidden.indexOf(s.t.key) >= 0);
      if (editing) editButtons(s.card, s.t.key);
      s.card.hidden = false;
      grid.appendChild(s.card);
    });

    if (window.TDC && window.TDC.sortable) window.TDC.sortable(grid);

    // All clear: one line naming the tiles with nothing to do, each a link.
    var clear = document.getElementById('allclear');
    clear.textContent = '';
    clear.hidden = !calm.length;
    if (calm.length) {
      clear.innerHTML = window.TDC.icon('check');
      clear.appendChild(el('strong', {}, 'All clear:'));
      calm.forEach(function (s, i) {
        var name = (s.data && s.data.title) || s.t.title;
        clear.appendChild(s.data && s.data.link ? el('a', { href: s.data.link }, name) : el('span', {}, name));
        if (i < calm.length - 1) clear.appendChild(document.createTextNode(' · '));
      });
    }

    // No "Needs you today" banner (DESIGN §5 Home): the red and amber rows at the top are that list.
    var need = list.filter(function (s) { return s.kind === 'alert' || s.kind === 'warn'; });
    var appList = Object.keys(appAlerts).map(function (k) { return appAlerts[k]; }).filter(Boolean);
    var count = need.length + appList.length;
    var worst = need.some(function (s) { return s.kind === 'alert'; }) || appList.length ? 'alert' : 'warn';

    // Start line: the next clinic day's headline, and how many things need you.
    var start = document.getElementById('startline');
    start.textContent = '';
    var hl = list.filter(function (s) { return s.t.headline && s.data && s.data.headline; })[0];
    if (hl && !editing) {
      start.appendChild(document.createTextNode(hl.data.headline));
      if (count) {
        start.appendChild(document.createTextNode(' · '));
        start.appendChild(el('span', { 'data-status': worst }, count + ' need you'));
      }
    }
    start.hidden = !start.textContent;
    var ht = document.getElementById('home-title');
    if (ht) ht.classList.toggle('tdc-visually-hidden', !start.hidden);

    var tools = document.getElementById('home-tools');
    tools.textContent = '';
    tools.hidden = !tiles.length;
    if (editing) {
      var reset = el('button', { type: 'button', 'class': 'tdc-btn' }, 'Reset to my role’s tiles');
      reset.addEventListener('click', function () { prefs = { order: [], hidden: [] }; save(true); });
      var done = el('button', { type: 'button', 'class': 'tdc-btn tdc-btn-primary' }, 'Done');
      done.addEventListener('click', function () { editing = false; draw(); });
      tools.appendChild(reset); tools.appendChild(done);
    } else {
      var cz = el('button', { type: 'button', 'class': 'tdc-btn' }, 'Customize my home');
      cz.addEventListener('click', function () { editing = true; draw(); });
      tools.appendChild(cz);
    }
  }

  function edit(key, what) {
    var keys = orderedKeys();
    var i = keys.indexOf(key);
    if (what === 'up' && i > 0) { keys.splice(i, 1); keys.splice(i - 1, 0, key); prefs.order = keys; }
    if (what === 'down' && i < keys.length - 1) { keys.splice(i, 1); keys.splice(i + 1, 0, key); prefs.order = keys; }
    if (what === 'hide') {
      var h = prefs.hidden.indexOf(key);
      if (h >= 0) prefs.hidden.splice(h, 1); else prefs.hidden.push(key);
    }
    save(false);
  }

  function save(reset) {
    var body = reset ? 'reset=1' : 'order=' + encodeURIComponent(prefs.order.join(',')) + '&hidden=' + encodeURIComponent(prefs.hidden.join(','));
    draw();
    fetch('/account/home', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body })
      .then(function (r) { if (!r.ok) throw new Error(); })
      .catch(function () { if (window.TDC.toast) window.TDC.toast('Couldn’t save your home. Try again.'); });
  }

  // CONTRACT §5b: a standalone app's tile is one label/number row in its card.
  function renderAppRow(row, t, r) {
    row.textContent = '';
    var tile = r && r.ok ? r.tile : null;
    var label = tile && tile.link ? el('a', { href: tile.link, target: '_blank', rel: 'noopener' }, tile.title || t.title) : el('span', {}, (tile && tile.title) || t.title);
    row.appendChild(label);
    var v = el('span', { 'class': 'tdc-kv-value' }, tile ? (tile.value || '—') : 'Not responding');
    if (tile && tile.status !== 'ok') v.setAttribute('data-status', tile.status);
    if (!tile) v.className += ' tdc-muted';
    row.appendChild(v);
    appAlerts[t.url] = tile && tile.status === 'alert' ? { text: (tile.value ? tile.value + ' ' : '') + (tile.title || t.title), href: tile.link } : null;
    draw();
  }
  function loadAppRow(row, t) {
    window.TDC.getJson(t.url).then(function (r) { renderAppRow(row, t, r); }).catch(function () { renderAppRow(row, t, null); });
  }

  function loadTile(t) {
    var s = state[t.key];
    window.TDC.getJson(t.url).then(function (r) {
      s.data = r.ok && r.tile ? r.tile : 'down';
    }).catch(function () { s.data = 'down'; }).then(function () {
      s.kind = kindOf(t, s.data);
      draw();
    });
  }

  var nav;
  window.TDC.ready.then(function (ctx) {
    nav = ctx.nav;
    // Office apps: Supply Room, Office Tasks (open in a new tab).
    var links = document.getElementById('links');
    nav.links.forEach(function (l) {
      var card = el('section', { 'class': 'tdc-card tdc-tile tdc-link-card', 'data-module': l.id || '', 'aria-label': l.name });
      card.appendChild(head(l.icon, l.name, l.url, true));
      var rows = el('div', { 'class': 'tdc-kv', 'data-app': l.id || '' });
      card.appendChild(rows);
      card.appendChild(el('div', { 'class': 'tdc-muted tdc-link-note' }, 'Opens in a new tab'));
      links.appendChild(card);
    });
    document.getElementById('links-section').hidden = !nav.links.length;

    // Coming next: suite modules not set up yet.
    var have = {};
    nav.modules.forEach(function (m) { have[m.id] = true; });
    var planned = document.getElementById('planned');
    PLANNED.filter(function (p) { return !have[p.id]; }).forEach(function (p) {
      var d = el('div', { 'data-module': p.id });
      d.appendChild(iconBox(p.icon));
      var t = el('div');
      t.appendChild(el('strong', {}, p.name));
      t.appendChild(el('span', {}, 'Planned'));
      d.appendChild(t);
      planned.appendChild(d);
    });
    document.getElementById('planned-section').hidden = !planned.children.length;
    return window.TDC.getJson('/api/tiles');
  }).then(function (r) {
    if (r.home) prefs = { order: r.home.order || [], hidden: r.home.hidden || [] };
    var appTiles = r.tiles.filter(function (t) { return t.app; });
    tiles = r.tiles.filter(function (t) { return !t.app; });
    tiles.forEach(function (t) { if (!t.key) t.key = t.module + '/' + (t.id || 'down'); });
    appTiles.forEach(function (t) {
      var box = document.querySelector('.tdc-kv[data-app="' + t.module + '"]');
      if (!box) return;
      var row = el('div', { 'class': 'tdc-kv-row' }, t.title);
      box.appendChild(row);
      loadAppRow(row, t);
      setInterval(function () { if (!document.hidden) loadAppRow(row, t); }, (t.refreshSeconds || 120) * 1000);
    });
    document.getElementById('tiles-section').hidden = !tiles.length;
    document.getElementById('no-tiles').hidden = !!(r.tiles.length || nav.links.length);
    tiles.forEach(function (t) {
      var card = el('div', { 'class': 'tdc-hrow-item', 'data-module': t.module });
      state[t.key] = { t: t, card: card, data: null, kind: 'loading' };
      if (t.down && !t.url) { state[t.key].data = 'down'; state[t.key].kind = 'down'; return; }
      loadTile(t);
      setInterval(function () { if (!document.hidden && !editing) loadTile(t); }, (t.refreshSeconds || 300) * 1000);
    });
    draw();
  }).catch(function () { /* shell.js handles login/lock redirects */ });
})();
