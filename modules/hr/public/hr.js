/* HR: search, status tiles, Group by, picture uploads. No inline scripts (CONTRACT §6). */
(function () {
  'use strict';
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
})();
