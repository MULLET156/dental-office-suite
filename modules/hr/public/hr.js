/* HR: signature pad, form search, file attach, print. No inline scripts (CONTRACT §6). */
(function () {
  'use strict';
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
  var find = document.getElementById('hr-find');
  if (find) find.addEventListener('input', function () {
    var q = find.value.trim().toLowerCase();
    document.querySelectorAll('[data-hr-find]').forEach(function (r) { r.hidden = q && r.dataset.hrFind.indexOf(q) < 0; });
    document.querySelectorAll('main section').forEach(function (s) { s.hidden = !s.querySelector('[data-hr-find]:not([hidden])'); });
  });
  document.querySelectorAll('[data-attach]').forEach(function (inp) {
    var msg = document.querySelector('[data-attach-msg]');
    inp.addEventListener('change', function () {
      var f = inp.files[0]; if (!f) return;
      if (f.size > 15 * 1024 * 1024) { msg.textContent = 'That file is over 15 MB.'; return; }
      msg.textContent = 'Attaching…';
      fetch(inp.dataset.attach, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': f.type || 'application/octet-stream' }, body: f })
        .then(function (r) { return r.json(); }).then(function (j) { if (j.ok) location.reload(); else msg.textContent = j.message; })
        .catch(function () { msg.textContent = 'It didn’t attach. Please try again.'; });
    });
  });
  document.querySelectorAll('[data-hr-all]').forEach(function (a) { a.addEventListener('change', function () { a.closest('fieldset').querySelectorAll('input[name=person]').forEach(function (c) { c.checked = a.checked; }); }); });
  document.querySelectorAll('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  document.querySelectorAll('form.hr-paper').forEach(function (f) { f.addEventListener('submit', function (e) { if (f.dataset.sent) { e.preventDefault(); return; } f.dataset.sent = '1'; setTimeout(function () { delete f.dataset.sent; }, 4000); }); });
})();
