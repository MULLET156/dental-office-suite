/* HR: search, status tiles, Group by, picture uploads, signing, printing. No inline scripts (CONTRACT §6). */
(function () {
  'use strict';
  var here = document.body.dataset.hrHere; if (here && history.replaceState) history.replaceState(null, '', here); // see home4post() in lib/app.js
  var find = document.getElementById('hr-find'), tiles = [].slice.call(document.querySelectorAll('[data-hr-tile]')), pick = 'all';
  function apply() {
    var q = find ? find.value.trim().toLowerCase() : '', any = false;
    document.querySelectorAll('[data-hr-row]').forEach(function (r) {
      var ok = (pick === 'all' || r.dataset.hrRow.split(' ').indexOf(pick) >= 0) && r.dataset.hrFind.indexOf(q) >= 0; r.hidden = !ok; any = any || ok;
    });
    document.querySelectorAll('.hr-group').forEach(function (s) { if (s.querySelector('[data-hr-row]')) s.hidden = !s.querySelector('[data-hr-row]:not([hidden])'); });
    var none = document.getElementById('hr-none'); if (none) none.hidden = any;
  }
  tiles.forEach(function (t) { t.addEventListener('click', function () { pick = t.dataset.hrTile; tiles.forEach(function (o) { o.setAttribute('aria-pressed', String(o === t)); }); apply(); }); });
  if (find) find.addEventListener('input', apply);
  // Group by is remembered on this device.
  var by = document.querySelectorAll('[data-hr-group]');
  if (by.length) {
    var saved = null; try { saved = localStorage.getItem('hr-group'); } catch (e) { /* private window */ }
    by.forEach(function (a) {
      a.addEventListener('click', function () { try { localStorage.setItem('hr-group', a.dataset.hrGroup); } catch (e) { /* fine */ } });
      if (saved === a.dataset.hrGroup && !location.search && !a.hasAttribute('aria-current')) location.replace(a.href);
    });
  }
  // Phone photos are big, and iPhones may send HEIC: make each one a JPEG, 2000px on the long side.
  function shrink(file) {
    if (!/^image\//.test(file.type) || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file).then(function (bmp) {
      var k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (r) { c.toBlob(function (b) { r(b || file); }, 'image/jpeg', 0.88); });
    }).catch(function () { return file; });
  }
  document.querySelectorAll('[data-hr-upload]').forEach(function (inp) {
    var msg = document.querySelector('[data-hr-msg]');
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; if (!f) return; msg.textContent = 'Adding…';
      shrink(f).then(function (b) {
        if (b.size > 10 * 1024 * 1024) throw new Error('That file is over 10 MB.');
        return fetch(inp.dataset.hrUpload, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': b.type || 'application/octet-stream' }, body: b });
      }).then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw new Error(j.message); location.reload(); })
        .catch(function (e) { inp.value = ''; msg.textContent = e instanceof SyntaxError || e instanceof TypeError ? 'It didn’t go through. Please try again.' : e.message; });
    });
  });
  // Signature pad, tables with more rows, tick everyone, print, no double sending.
  document.querySelectorAll('[data-pad]').forEach(function (pad) {
    var c = pad.querySelector('canvas'), out = pad.querySelector('input'), g = c.getContext('2d'), lines = [], cur = null;
    function at(e) { var r = c.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 600 / r.width), Math.round((e.clientY - r.top) * 160 / r.height)]; }
    function draw() {
      g.clearRect(0, 0, 600, 160); g.lineWidth = 2.5; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1F2D33';
      lines.forEach(function (l) { g.beginPath(); l.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); if (l.length === 1) g.lineTo(l[0][0] + 1, l[0][1]); g.stroke(); });
      out.value = lines.length ? JSON.stringify(lines) : '';
    }
    c.addEventListener('pointerdown', function (e) { e.preventDefault(); c.setPointerCapture(e.pointerId); cur = [at(e)]; lines.push(cur); draw(); });
    c.addEventListener('pointermove', function (e) { if (!cur) return; var p = at(e), q = cur[cur.length - 1]; if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 2) { cur.push(p); draw(); } });
    ['pointerup', 'pointercancel'].forEach(function (n) { c.addEventListener(n, function () { cur = null; }); });
    pad.querySelector('[data-pad-clear]').addEventListener('click', function () { lines = []; draw(); });
  });
  document.querySelectorAll('.hr-rows').forEach(function (set) {
    var extra = [].slice.call(set.querySelectorAll('[data-extra]')); if (!extra.length) return;
    extra.forEach(function (r) { r.hidden = true; });
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tdc-btn'; b.textContent = 'Add another';
    b.addEventListener('click', function () { var r = extra.shift(); r.hidden = false; r.querySelector('input').focus(); if (!extra.length) b.remove(); });
    set.appendChild(b);
  });
  document.querySelectorAll('[data-hr-all]').forEach(function (a) { a.addEventListener('change', function () { a.closest('fieldset').querySelectorAll('input[name=person]').forEach(function (c) { c.checked = a.checked; }); }); });
  document.querySelectorAll('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  document.querySelectorAll('form.hr-paper').forEach(function (f) { f.addEventListener('submit', function (e) { if (f.dataset.sent) { e.preventDefault(); return; } f.dataset.sent = '1'; setTimeout(function () { delete f.dataset.sent; }, 4000); }); });
  if (document.querySelector('[data-hr-running]')) setTimeout(function () { location.reload(); }, 15000);
  // Import: many files, one after another. The name goes inside the body, never in the address.
  document.querySelectorAll('[data-hr-import]').forEach(function (inp) {
    var msg = document.querySelector('[data-hr-msg]');
    inp.addEventListener('change', function () {
      var list = [].slice.call(inp.files || []), n = 0, bad = []; if (!list.length) return;
      (function next() {
        var f = list.shift(); if (!f) { if (n) location.reload(); inp.value = ''; if (bad.length) { msg.textContent = bad.join(' '); if (n) alertLater(bad); } return; }
        msg.textContent = 'Adding ' + f.name + '…';
        shrink(f).then(function (b) { return fetch(inp.dataset.hrImport, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: new Blob([JSON.stringify({ name: f.name }) + '\n', b]) }); })
          .then(function (r) { return r.json(); }).then(function (j) { if (j.ok) n++; else bad.push(j.message); }).catch(function () { bad.push(f.name + ' didn’t go through.'); }).then(next);
      })();
    });
  });
  // Import: only the boxes that fit what the file is. Without this script they all show, and still work.
  document.querySelectorAll('[data-hr-kinds]').forEach(function (f) {
    var fit = function () { var k = f.elements.as.value.split(':')[0]; f.querySelectorAll('[data-hr-for]').forEach(function (d) { d.hidden = d.dataset.hrFor.split(' ').indexOf(k) < 0; }); };
    f.elements.as.addEventListener('change', fit); fit();
  });
  try { var old = sessionStorage.getItem('hr-import'), line = document.querySelector('[data-hr-msg]'); if (old && line) { line.textContent = old; sessionStorage.removeItem('hr-import'); } } catch (e) { /* fine */ }
  function alertLater(bad) { try { sessionStorage.setItem('hr-import', bad.join(' ')); } catch (e) { /* fine */ } }
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var ok = function () { var t = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = t === 'Copied' ? 'Copy' : t; }, 1500); };
      var old = function () { var a = document.createElement('textarea'); a.value = b.dataset.copy; document.body.appendChild(a); a.select(); try { if (document.execCommand('copy')) ok(); } catch (e) { /* they can still select it */ } a.remove(); b.focus(); };
      if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(ok, old); else old();
    });
  });
  // Adding a license with its PDF or picture in one go: save the entry, add the files, then open it.
  document.querySelectorAll('[data-hr-withfile]').forEach(function (f) {
    var box = f.querySelector('[data-hr-pick]'), inp = box.querySelector('input'), msg = box.querySelector('[data-hr-msg]'), btn = f.querySelector('button[type=submit]'), words = msg.textContent; box.hidden = false;
    inp.addEventListener('change', function () { var l = [].slice.call(inp.files || []); msg.textContent = l.length > 4 ? 'Choose up to 4 files.' : l.length ? 'Chosen: ' + l.map(function (x) { return x.name; }).join(', ') : words; });
    f.addEventListener('submit', function (e) {
      var list = [].slice.call(inp.files || []); if (!list.length) return; e.preventDefault();
      var say = function (t) { msg.textContent = t; msg.scrollIntoView({ block: 'center' }); btn.disabled = false; }; if (list.length > 4) return say('Choose up to 4 files.');
      btn.disabled = true; msg.textContent = 'Saving…';
      Promise.all(list.map(shrink)).then(function (files) {
        if (files.some(function (b) { return b.size > 10 * 1024 * 1024; })) throw new Error('A file is over 10 MB.');
        var sent = new URLSearchParams(new FormData(f)); sent.set('reply', 'json'); return fetch(f.action, { method: 'POST', credentials: 'same-origin', body: sent }).then(function (r) { return r.json(); }).then(function (j) {
          if (!j.ok) throw new Error(j.message); var bad = '';
          return files.reduce(function (p, b) { return p.then(function () { return fetch(j.url + '/file', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': b.type || 'application/octet-stream' }, body: b }); }).then(function (r) { return r.json(); }).then(function (k) { if (!k.ok) bad = k.message; }); }, Promise.resolve())
            .catch(function () { bad = 'A file didn’t go through.'; }).then(function () { if (bad) alertLater([bad + ' The entry is saved: add the file here.']); location.href = j.url; });
        });
      }).catch(function (e2) { say(e2.message && !/JSON|fetch/i.test(e2.message) ? e2.message : 'That didn’t go through. Please try again.'); });
    });
  });
})();
