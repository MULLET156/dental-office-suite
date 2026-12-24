'use strict';
// Everything typed here is locked on this phone before it's sent. The key is the part of the link after
// the dot, which browsers never send to a website.
(function () {
  var $ = function (s) { return document.querySelector(s); }; var enc = new TextEncoder();
  var show = function (id) { ['wait', 'bad', 'form', 'sending', 'done'].forEach(function (x) { $('#' + x).hidden = x !== id; }); window.scrollTo(0, 0); };
  var m = location.hash.match(/^#([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/); if (!m || !window.crypto || !crypto.subtle) { show('bad'); return; } var id = m[1];
  var un = function (s) { return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }); };
  var to = function (b) { var s = ''; b.forEach(function (c) { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  var base = crypto.subtle.importKey('raw', un(m[2]), 'HKDF', false, ['deriveKey']);
  var keyFor = function (w) { return base.then(function (k) { return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('hr-signup ' + w) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }); };
  var open = function (w, s) { var b = un(s); return keyFor(w).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: enc.encode(w + ':' + id) }, k, b.slice(12)); }).then(function (d) { return JSON.parse(new TextDecoder().decode(d)); }); };
  var seal = function (w, o) { var iv = crypto.getRandomValues(new Uint8Array(12)); return keyFor(w).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: enc.encode(w + ':' + id) }, k, enc.encode(JSON.stringify(o))); }).then(function (d) { var b = new Uint8Array(12 + d.byteLength); b.set(iv); b.set(new Uint8Array(d), 12); return to(b); }); };
  var ask = function () { return fetch('/welcome/box/' + id, { cache: 'no-store' }).then(function (r) { if (r.status === 404) throw new Error('gone'); if (!r.ok) throw new Error('busy'); return r.json(); }); };
  var f = $('#form'); for (var i = 1; i <= 31; i++) f.elements.bd.add(new Option(i, i));
  var err = function (t, el) { var e = $('#err'); e.textContent = t; e.hidden = !t; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } else if (t) e.scrollIntoView({ block: 'center' }); };
  var finish = function (r) { $('[data-title]').textContent = r.title; var ul = $('[data-next]'); ul.textContent = ''; (r.next || []).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }); show('done'); };
  var tries = 0; var LATE = { title: 'Your answers are in', next: ['The office’s computer hasn’t confirmed yet. It picks them up by itself, so you don’t need to do anything.', 'You can close this page, or open the link again later to check.'] };
  function watch() { show('sending'); tries = 0; look(); }
  function look() {
    var again = function (ms) { tries++; if (tries === 25) finish(LATE); if (tries < 200) setTimeout(look, ms); };
    ask().then(function (x) {
      if (x.state === 'done') return open('reply', x.reply).then(finish);
      if (x.state === 'open') return (x.reply ? open('reply', x.reply) : Promise.resolve({ title: 'Please try again.' })).then(function (r) { show('form'); err(r.title); });
      again(4000);
    }).catch(function () { again(8000); });
  }
  f.addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); err(''); var o = {}; new FormData(f).forEach(function (v, k) { o[k] = String(v).trim(); });
    var need = [['phone', 'Add your phone number.'], ['email', 'Add your email.'], ['address', 'Add your address.'], ['en0', 'Add someone we can call in an emergency.'], ['ep0', 'Add their phone number.'], ['login', 'Choose a user name.']]; for (var n = 0; n < need.length; n++) if (!o[need[n][0]]) return err(need[n][1], f.elements[need[n][0]]);
    if (!f.elements.email.checkValidity()) return err('Check your email address.', f.elements.email); o.login = o.login.toLowerCase(); if (!/^[a-z0-9][a-z0-9._-]{1,29}$/.test(o.login)) return err('For the user name, use letters and numbers, no spaces.', f.elements.login);
    if (/(^|\D)\d{3}-\d{2}-\d{4}(\D|$)/.test(JSON.stringify(o))) return err('That looks like a Social Security number. Please take it out.');
    var b = f.querySelector('button'); b.disabled = true;
    seal('form', o).then(function (s) { return fetch('/welcome/box/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ form: s }) }); }).then(function (r) { b.disabled = false; if (!r.ok && r.status !== 409) throw new Error('no'); watch(); }).catch(function () { b.disabled = false; err('That didn’t go through. Check your connection and try again. Nothing you typed is lost.'); });
  });
  ask().then(function (x) { return open('hello', x.hello).then(function (h) { document.title = 'Welcome to ' + h.office; $('[data-office]').textContent = h.office; $('[data-first]').textContent = h.first; if (h.email) f.elements.email.value = h.email; if (h.phone) f.elements.phone.value = h.phone; f.elements.login.value = h.login || ''; if (x.state === 'open') show('form'); else watch(); }); })
    .catch(function (e) { if (e.message !== 'gone' && e.name !== 'OperationError') $('#why').textContent = 'We couldn’t reach the page. Check your connection and open the link again.'; show('bad'); });
})();
