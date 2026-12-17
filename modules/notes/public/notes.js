/* Smart Notes page script. No inline scripts (CONTRACT §6).
 *
 * Text gets into the dictation box by typing, or by Wispr Flow, which types into
 * whichever box has focus. There is deliberately NO browser speech recognition
 * here (Chrome's Web Speech API sends audio to Google). A later built-in mic with
 * local Whisper would be one more "text source" that fills the same box; see
 * TEXT_SOURCES below.
 *
 * The dictation stays in this page only: it is not saved on the device and it is
 * cleared when you tap Discard or leave and come back.
 */
(function () {
  'use strict';

  // Ways text can get into the box: the keyboard and Wispr Flow (both just type), and the
  // office mic (speech to text on the office server, lib/whisper.js; no browser speech API).
  var TEXT_SOURCES = ['keyboard-or-wispr-flow', 'office-mic'];
  window.TDCVoice = { textSources: TEXT_SOURCES };

  var box = document.getElementById('dictation');
  var form = document.getElementById('dictate-form');

  if (box) {
    // Focus the box so Wispr Flow types straight into it (autofocus can be skipped on some tablets).
    if (document.activeElement !== box) box.focus();
    // Coming back with the Back button: don't bring old dictation back.
    window.addEventListener('pageshow', function (e) { if (e.persisted && !box.hasAttribute('data-keep')) box.value = ''; });
    if (box.value) box.setAttribute('data-keep', '1'); // shown again after an error: keep it
  }

  var clearBtn = document.getElementById('clear-btn');
  if (clearBtn && box) {
    clearBtn.addEventListener('click', function () {
      var old = box.value;
      box.value = '';
      box.focus();
      if (old && window.TDC && window.TDC.toast) {
        window.TDC.toast('Dictation cleared', { action: 'Undo', onAction: function () { box.value = old; old = ''; box.focus(); } });
        setTimeout(function () { old = ''; }, 8000);
      }
    });
  }

  if (form) {
    form.addEventListener('submit', function (e) {
      if (!box.value.trim()) { e.preventDefault(); box.focus(); setStatus('draft-status', 'The dictation box is empty.'); return; }
      var btn = document.getElementById('draft-btn');
      if (btn.disabled) { e.preventDefault(); return; }
      btn.disabled = true;
      // Progress, so a few seconds never look frozen (#18).
      setStatus('draft-status', 'Reading the chart…');
      setTimeout(function () { setStatus('draft-status', 'Drafting…'); }, 1500);
      setTimeout(function () { setStatus('draft-status', 'Still drafting… almost there.'); }, 12000);
    });
  }

  // ---- Draft page
  function setStatus(id, text) { var el = document.getElementById(id); if (el) el.textContent = text; }

  var draftForm = document.getElementById('draft-form');
  if (draftForm) {
    var confirmBtn = document.getElementById('confirm-btn');
    var submitting = false;
    draftForm.addEventListener('submit', function (e) {
      var by = e.submitter;
      if (submitting) { e.preventDefault(); return; }
      if (by && by.id === 'discard-btn') {
        e.preventDefault();
        openDiscard();
        return;
      }
      submitting = true;
      if (by && by.value === 'confirm') { by.disabled = true; setStatus('confirm-status', 'Writing to Open Dental and reading it back…'); addHidden('confirm'); }
    });
    // A disabled submit button isn't sent; keep the chosen action.
    function addHidden(v) { var i = document.createElement('input'); i.type = 'hidden'; i.name = 'action'; i.value = v; draftForm.appendChild(i); }

    // Editing a line after a red problem: let the person save to re-check.
    // Note: show the group list or the addendum choice.
    var types = draftForm.querySelectorAll('input[name="noteType"]');
    function syncType() {
      var v = 'group';
      types.forEach(function (r) { if (r.checked) v = r.value; });
      draftForm.querySelectorAll('[data-show-for]').forEach(function (el) { el.hidden = el.getAttribute('data-show-for') !== v; });
    }
    types.forEach(function (r) { r.addEventListener('change', syncType); });
    if (types.length) syncType();

    // Discard asks first (DESIGN.md §11 dialog).
    var dlg = document.getElementById('discard-dialog');
    function openDiscard() { if (!dlg) return; dlg.hidden = false; document.getElementById('discard-no').focus(); }
    function closeDiscard() { dlg.hidden = true; document.getElementById('discard-btn').focus(); }
    if (dlg) {
      document.getElementById('discard-no').addEventListener('click', closeDiscard);
      dlg.addEventListener('click', function (e) { if (e.target === dlg) closeDiscard(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !dlg.hidden) closeDiscard(); });
      document.getElementById('discard-yes').addEventListener('click', function () { submitting = true; addHidden('discard'); draftForm.submit(); });
    }
  }

  // ---- Office mic: record here, turn into text on the office server, add to the box.
  // The recording lives only in this page's memory and is dropped after it is sent.
  var micBtn = document.getElementById('mic-btn');
  // The mic types into its own box: Dictation on the first screen, Add or correct on the note.
  if (micBtn && micBtn.getAttribute('data-target')) box = document.getElementById(micBtn.getAttribute('data-target')) || box;
  if (micBtn && box) {
    var micLabel = document.getElementById('mic-label');
    var micStatus = document.getElementById('mic-status');
    var rec = null;
    var say = function (t) { if (micStatus) micStatus.textContent = t; };
    var level = document.getElementById('mic-level');
    var srcInput = document.getElementById('text-source');
    var editedInput = document.getElementById('mic-edited');
    var secondsInput = document.getElementById('mic-seconds');
    var afterMic = null; // the box's text right after the mic last added to it
    var LIMIT = 180; // seconds; the server takes at most 3 minutes
    box.addEventListener('input', function () {
      if (afterMic !== null && box.value !== afterMic && editedInput) editedInput.value = '1';
    });

    var toWav = function (chunks, rate, from, to) {
      if (from != null) chunks = chunks.slice(from, to);
      var n = 0; chunks.forEach(function (c) { n += c.length; });
      var all = new Float32Array(n); var o = 0;
      chunks.forEach(function (c) { all.set(c, o); o += c.length; });
      var ratio = rate / 16000; var len = Math.floor(n / ratio);
      var buf = new ArrayBuffer(44 + len * 2); var v = new DataView(buf);
      var w = function (off, str) { for (var i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      w(36, 'data'); v.setUint32(40, len * 2, true);
      for (var j = 0; j < len; j++) {
        // Average the samples that fall into each 16 kHz slot (simple low-pass while downsampling).
        var a = Math.floor(j * ratio), b = Math.min(n, Math.floor((j + 1) * ratio)), sum = 0;
        for (var k = a; k < b; k++) sum += all[k];
        var x = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
        v.setInt16(44 + j * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      }
      return new Blob([buf], { type: 'audio/wav' });
    };

    var insert = function (text) {
      if (!text) return;
      var start = box.selectionStart == null ? box.value.length : box.selectionStart;
      var end = box.selectionEnd == null ? start : box.selectionEnd;
      var before = box.value.slice(0, start); var after = box.value.slice(end);
      var add = (before && !/\s$/.test(before) ? ' ' : '') + text;
      box.value = before + add + after;
      box.selectionStart = box.selectionEnd = (before + add).length;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      afterMic = box.value;
      if (srcInput) srcInput.value = 'mic';
      box.focus();
    };

    // Live words (Ryan, 2026-12-14, like Treatment Planner): while listening, the words said so far
    // show under the mic a second or two behind. The recording is cut into pieces of about 10 s at a
    // quiet moment; each finished piece is turned into text once, so at Stop only the last piece is
    // left. Nothing is kept; the preview is never sent anywhere else.
    var live = document.getElementById('mic-live');
    var LIVE_EVERY = 1500, PIECE = 10;
    var showLive = function (r, tail) {
      if (!live) return;
      var t = (r.done.join(' ') + ' ' + (tail || '')).replace(/\s+/g, ' ').trim();
      live.textContent = t; live.hidden = !t;
    };
    var quietCut = function (r, end) {
      var per = 4096 / r.ctx.sampleRate, back = Math.max(r.from + 1, end - Math.ceil(2 / per)), best = end, low = Infinity;
      for (var i = back; i < end; i++) { if (r.rms[i] < low) { low = r.rms[i]; best = i + 1; } }
      return best;
    };
    var liveTick = function (r) {
      if (!live || r.busy || rec !== r) return;
      var end = r.chunks.length, secs = (end - r.from) * 4096 / r.ctx.sampleRate;
      if (secs < 1) return;
      var closing = secs >= PIECE, to = closing ? quietCut(r, end) : end;
      r.busy = true;
      fetch(micBtn.getAttribute('data-url') + '?live=1', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: toWav(r.chunks, r.ctx.sampleRate, r.from, to), credentials: 'same-origin' })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (j) {
          if (!j || r.stopped) return;
          if (closing) { if (j.text) r.done.push(j.text); r.from = to; showLive(r, ''); } else showLive(r, j.text);
        })
        .catch(function () { /* the next update tries again */ })
        .then(function () { r.busy = false; });
    };

    var stop = function () {
      if (!rec) return;
      var r = rec; rec = null; r.stopped = true;
      clearInterval(r.tick); clearInterval(r.liveTick);
      if (level) { level.value = 0; level.hidden = true; }
      micBtn.setAttribute('aria-pressed', 'false'); if (micLabel) micLabel.textContent = 'Office mic';
      r.node.disconnect(); r.src.disconnect(); r.stream.getTracks().forEach(function (t) { t.stop(); });
      var done = r.done.join(' ');
      var wav = toWav(r.chunks, r.ctx.sampleRate, r.from, r.chunks.length); r.chunks = []; r.rms = []; r.ctx.close();
      var finish = function (text, seconds) {
        if (live) { live.textContent = ''; live.hidden = true; }
        var all = (done + ' ' + (text || '')).replace(/\s+/g, ' ').trim();
        if (secondsInput) secondsInput.value = String((Number(secondsInput.value) || 0) + (Number(seconds) || 0));
        insert(all);
        say(all ? 'Added. Check it, then tap ' + (micBtn.getAttribute('data-next') || 'Draft') + '.' : 'Nothing was heard. Try again a little closer to the mic.');
        micBtn.disabled = false;
      };
      if (wav.size < 16000) {
        if (done) { finish('', 0); return; }
        if (live) { live.textContent = ''; live.hidden = true; }
        say('That was too short. Tap and speak again.'); return;
      }
      micBtn.disabled = true; say('Turning speech into text…');
      fetch(micBtn.getAttribute('data-url'), { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav, credentials: 'same-origin' })
        .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
        .then(function (r2) {
          if (!r2.ok) {
            if (done) { finish('', 0); say('Added what was heard before the end (' + (r2.j.error || 'the last part failed') + ').'); return; }
            say(r2.j.error || 'Speech to text failed.'); micBtn.disabled = false; return;
          }
          finish(r2.j.text, r2.j.seconds);
        })
        .catch(function () {
          if (done) { finish('', 0); say('Added what was heard; the office server could not be reached for the last part.'); return; }
          say('The office server could not be reached. Try again.'); micBtn.disabled = false;
        });
    };

    micBtn.addEventListener('click', function () {
      if (rec) { stop(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('This browser can\'t use the microphone here.'); return; }
      navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
        var AC = window.AudioContext || window.webkitAudioContext;
        var ctx = new AC();
        var src = ctx.createMediaStreamSource(stream);
        var node = ctx.createScriptProcessor(4096, 1, 1);
        var r = { ctx: ctx, src: src, node: node, stream: stream, chunks: [], rms: [], from: 0, done: [], busy: false, stopped: false, started: Date.now() };
        node.onaudioprocess = function (e) {
          var data = e.inputBuffer.getChannelData(0);
          r.chunks.push(new Float32Array(data));
          var sq = 0; for (var q = 0; q < data.length; q += 8) sq += data[q] * data[q]; r.rms.push(sq);
          if (level) { var peak = 0; for (var i = 0; i < data.length; i += 16) peak = Math.max(peak, Math.abs(data[i])); level.value = Math.min(1, peak * 2); }
          if (Date.now() - r.started > LIMIT * 1000) stop();
        };
        src.connect(node); node.connect(ctx.destination);
        rec = r;
        micBtn.setAttribute('aria-pressed', 'true'); if (micLabel) micLabel.textContent = 'Stop';
        if (level) level.hidden = false;
        var show = function () {
          var t = Math.floor((Date.now() - r.started) / 1000);
          say('Listening… ' + Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2) + ' (3:00 at most). Tap Stop when you\'re done.');
        };
        show(); r.tick = setInterval(show, 1000);
        if (live) { live.textContent = ''; r.liveTick = setInterval(function () { liveTick(r); }, LIVE_EVERY); }
      }).catch(function () { say('The microphone wasn\'t allowed. Allow it in the browser\'s address bar, then try again.'); });
    });
    window.addEventListener('pagehide', function () { if (rec) { clearInterval(rec.tick); clearInterval(rec.liveTick); rec.stream.getTracks().forEach(function (t) { t.stop(); }); rec = null; } });
  }

  // ---- Settings: while the speech model downloads or starts, refresh the status line.
  var micState = document.getElementById('mic-state');
  if (micState && /downloading|starting/.test(micState.getAttribute('data-state'))) {
    var poll = setInterval(function () {
      fetch(micState.getAttribute('data-status-url'), { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.status === 'downloading') micState.textContent = 'Downloading the speech model… ' + j.progress + '%';
        else if (j.status === 'starting') micState.textContent = 'Starting the speech server…';
        else { clearInterval(poll); location.reload(); }
      }).catch(function () { /* try again next time */ });
    }, 2000);
  }
})();

// Quick picks and the live Board / Insurance status (Ryan, 2026-12-14).
(function () {
  var ta = document.getElementById('note-text');
  var bar = document.getElementById('note-status');
  if (!ta) return;

  // ---- Live status: re-check a moment after typing stops. The text is sent only to this module.
  var timer = null;
  function refresh() {
    if (!bar) return;
    fetch(bar.getAttribute('data-url'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: ta.value }), credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j) return;
        // Before you Confirm follows the note too: each item goes once the note has it (Ryan, 2026-12-14).
        var bc = document.getElementById('before-confirm-box'), bl = document.getElementById('before-confirm-list');
        if (bc && bl && Array.isArray(j.items)) {
          bl.textContent = '';
          j.items.forEach(function (it) {
            var li = document.createElement('li'), chip = document.createElement('span');
            chip.className = 'tdc-chip';
            chip.setAttribute('data-status', it.group === 'hold' || it.group === 'board' ? 'alert' : 'info');
            chip.textContent = it.group === 'hold' ? 'Fix first' : it.group === 'board' ? 'Board' : it.group === 'tip' ? 'Reminder' : 'Insurance';
            li.appendChild(chip); li.appendChild(document.createTextNode(' ' + it.text)); bl.appendChild(li);
          });
          bc.hidden = !j.items.length;
        }
        updateConfirmWhy(j);
        // The "Blanks to fill in" box follows the note as it is now.
        var box = document.getElementById('note-blanks');
        var list = document.getElementById('note-blanks-list');
        if (box && Array.isArray(j.blanks)) {
          box.hidden = !j.blanks.length;
          if (list) list.textContent = j.blanks.join(' · ');
        }
        ['board', 'insurance'].forEach(function (k) {
          var a = bar.querySelector('[data-kind="' + k + '"]');
          if (!a || !j[k]) return;
          var ok = j[k].ok;
          a.className = 'tdc-notestatus-item ' + (ok ? 'tdc-badge-ok' : 'tdc-badge-alert');
          var icon = a.querySelector('[data-icon]');
          if (icon && icon.getAttribute('data-icon') !== (ok ? 'shield-check' : 'alert')) {
            var n = document.createElement('span'); n.setAttribute('data-icon', ok ? 'shield-check' : 'alert');
            icon.replaceWith(n); if (window.TDC && window.TDC.hydrateIcons) window.TDC.hydrateIcons(a);
          }
          a.setAttribute('aria-label', (k === 'board' ? 'Board' : 'Insurance') + ': ' + (ok ? 'complete' : j[k].missing.length + ' missing'));
          var tip = a.querySelector('.tdc-tip');
          if (tip) tip.textContent = ok ? (k === 'board' ? 'Board' : 'Insurance') + ': nothing missing.' : j[k].missing.join('\n');
        });
      })
      .catch(function () {});
  }
  // "Before you can Confirm" (Ryan, 2026-12-17): rebuilt from the live status; items go as they are done.
  var cw = document.getElementById('confirm-why');
  function cwItem(kind, chip, status, text) {
    var li = document.createElement('li'); li.className = 'tdc-cw-item'; li.setAttribute('data-kind', kind);
    var c = document.createElement('span'); c.className = 'tdc-chip'; c.setAttribute('data-status', status); c.textContent = chip;
    var t = document.createElement('span'); t.className = 'tdc-cw-text'; t.textContent = text;
    li.appendChild(c); li.appendChild(document.createTextNode(' ')); li.appendChild(t);
    return li;
  }
  function updateConfirmWhy(j) {
    if (!cw || !cw.getAttribute('data-state') || !Array.isArray(j.items)) return;
    var list = document.getElementById('cw-list'); var count = document.getElementById('cw-count');
    var out = []; var stops = 0;
    var blanks = j.blanks || [];
    if (blanks.length) {
      var li = cwItem('blank', 'Fill in', 'alert', '');
      var wrap = li.querySelector('.tdc-cw-text'); wrap.className = 'tdc-cw-blanks';
      blanks.forEach(function (l) {
        var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tdc-btn tdc-btn-sm'; btn.setAttribute('data-goto-blank', l); btn.title = 'Show it in the note'; btn.textContent = l;
        wrap.appendChild(btn); wrap.appendChild(document.createTextNode(' '));
      });
      out.push(li); stops += blanks.length;
    }
    var groups = [['hold', 'Fix', 'alert'], ['board', 'Board', 'alert'], ['insurance', 'Insurance reminder', 'info'], ['tip', 'Reminder', 'info']];
    groups.forEach(function (g) {
      j.items.forEach(function (it) {
        if (it.group !== g[0]) return;
        out.push(cwItem(g[0], g[1], g[2], it.text));
        if (g[0] === 'hold' || g[0] === 'board') stops++;
      });
    });
    list.textContent = '';
    out.forEach(function (x) { list.appendChild(x); });
    cw.setAttribute('data-state', stops ? 'stop' : 'ready');
    if (count) count.textContent = stops ? stops + ' to do' : 'all done: tap Confirm';
  }
  // Show: jump to the blank in the note and select it.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-goto-blank]');
    if (!b) return;
    var mark = '___(' + b.getAttribute('data-goto-blank') + ')';
    var at = ta.value.indexOf(mark);
    ta.focus();
    if (at >= 0) { ta.setSelectionRange(at, at + mark.length); var lh = parseFloat(getComputedStyle(ta).lineHeight) || 20; ta.scrollTop = Math.max(0, (ta.value.slice(0, at).split('\n').length - 3) * lh); }
    ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  ta.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(refresh, 500); markDirty(); });
  // Save changes at the top shows when there's something to save (Ryan, 2026-12-14).
  var saveTop = document.getElementById('save-top');
  function markDirty() {
    if (!saveTop || saveTop.getAttribute('data-dirty') === '1') return;
    saveTop.setAttribute('data-dirty', '1');
    saveTop.lastChild && saveTop.lastChild.nodeType === 3 ? (saveTop.lastChild.textContent = ' Save changes (not saved yet)') : (saveTop.textContent = 'Save changes (not saved yet)');
  }

  // ---- Quick picks: swap the field's text in the note.
  function swap(row, next) {
    var label = row.getAttribute('data-label');
    var where = row.getAttribute('data-where');
    var cur = row.getAttribute('data-value');
    var text = ta.value;
    var blank = '___(' + label + ')';
    var from = where ? Math.max(0, text.indexOf(where)) : 0;
    var at = -1, len = 0;
    if (cur) { at = text.indexOf(cur, from); if (at < 0) at = text.indexOf(cur); len = cur.length; }
    if (at < 0) { at = text.indexOf(blank, from); if (at < 0) at = text.indexOf(blank); len = blank.length; }
    if (at < 0) {
      // The blank was changed (by hand, or by Update the note): find its line by the words around it.
      var pre = row.getAttribute('data-prefix') || '', suf = row.getAttribute('data-suffix') || '';
      var p0 = pre.trim() ? text.indexOf(pre, from) : -1;
      if (p0 < 0 && pre.trim()) p0 = text.indexOf(pre);
      if (p0 >= 0) {
        var start = p0 + pre.length;
        var lineEnd = text.indexOf('\n', start); if (lineEnd < 0) lineEnd = text.length;
        var e = suf.trim() ? text.indexOf(suf, start) : -1;
        var stop = e >= 0 && e <= lineEnd ? e : lineEnd;
        at = start; len = stop - start;
      }
    }
    if (at < 0) {
      if (window.TDC && window.TDC.toast) window.TDC.toast('That part of the note was edited by hand. Change it in the text.');
      return false;
    }
    ta.value = text.slice(0, at) + next + text.slice(at + len);
    row.setAttribute('data-value', next);
    row.querySelectorAll('[data-pick]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-pick') === next ? 'true' : 'false'); });
    markDone(row);
    markDirty();
    clearTimeout(timer); refresh(); paint();
    return true;
  }

  // ---- Highlights in the note (Ryan, 2026-12-14): yellow = still needs you, blue = can be changed.
  // A layer behind the (transparent) text box draws them; tapping one opens its choices.
  var hl = document.getElementById('note-hl');
  var spots = [];
  function findSpots() {
    var text = ta.value, out = [];
    var re = /___\([^)\n]{1,60}\)/g, m;
    while ((m = re.exec(text))) out.push({ a: m.index, b: m.index + m[0].length, kind: 'blank', label: m[0].slice(4, -1) });
    document.querySelectorAll('.tdc-pick').forEach(function (row) {
      var v = row.getAttribute('data-mark') || row.getAttribute('data-value');
      if (!v || v.length < 2) return;
      var where = row.getAttribute('data-where');
      var from = where ? Math.max(0, text.indexOf(where)) : 0;
      var i = text.indexOf(v, from); if (i < 0) i = text.indexOf(v);
      if (i < 0) return;
      if (out.some(function (o) { return i < o.b && i + v.length > o.a; })) return;
      out.push({ a: i, b: i + v.length, kind: 'pick', row: row });
    });
    out.sort(function (x, y) { return x.a - y.a; });
    return out;
  }
  function escHtml(t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  // The note box grows with its text, so the whole note shows without scrolling inside it.
  function fit() {
    var cs2 = window.getComputedStyle(ta);
    var borders = (parseFloat(cs2.borderTopWidth) || 0) + (parseFloat(cs2.borderBottomWidth) || 0);
    ta.style.height = 'auto';
    ta.style.height = (ta.scrollHeight + borders) + 'px';
  }
  function paint() {
    fit();
    if (!hl) return;
    spots = findSpots();
    var text = ta.value, html = '', at = 0;
    spots.forEach(function (s2) {
      var on = activeRow || hoverRow;
      var act = on && rowFor(s2) === on ? ' tdc-hl-active' : '';
      html += escHtml(text.slice(at, s2.a)) + '<mark class="tdc-hl-' + s2.kind + act + '">' + escHtml(text.slice(s2.a, s2.b)) + '</mark>';
      at = s2.b;
    });
    hl.innerHTML = html + escHtml(text.slice(at)) + '\n';
    // Same wrapping width as the text box, whose scroll bar (when it has one) takes some room.
    var bw = (parseFloat(cs && cs.borderLeftWidth) || 0) + (parseFloat(cs && cs.borderRightWidth) || 0);
    hl.style.right = Math.max(0, ta.offsetWidth - ta.clientWidth - bw) + 'px';
    hl.scrollTop = ta.scrollTop;
  }
  function rowFor(spot) {
    if (spot.row) return spot.row;
    var rows = document.querySelectorAll('.tdc-pick');
    for (var i = 0; i < rows.length; i++) if (rows[i].getAttribute('data-label') === spot.label) return rows[i];
    return null;
  }
  // While a choice row has the focus (its box or a button), its spot in the note lights up green.
  var activeRow = null, hoverRow = null;
  // Hovering a choice row lights up its spot too (Ryan, 2026-12-14).
  document.addEventListener('pointerover', function (e) {
    var row = e.target.closest && e.target.closest('.tdc-pick');
    if (row !== hoverRow) { hoverRow = row || null; paint(); }
  });
  document.addEventListener('focusin', function (e) {
    var row = e.target.closest && e.target.closest('.tdc-pick');
    if (row !== activeRow) { activeRow = row || null; paint(); }
  });
  if (hl) {
    // The layer copies the text box's own measurements, so the marks sit exactly under the words.
    var cs = window.getComputedStyle(ta);
    ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius',
      'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'tabSize'].forEach(function (k) { hl.style[k] = cs[k]; });
    hl.style.borderStyle = 'solid'; hl.style.borderColor = 'transparent';
    hl.style.backgroundColor = cs.backgroundColor;
    ta.classList.add('tdc-hl-on');
    ta.addEventListener('scroll', function () { hl.scrollTop = ta.scrollTop; });
    ta.addEventListener('input', paint);
    ta.addEventListener('click', function () {
      var pos = ta.selectionStart;
      var spot = spots.filter(function (x) { return pos >= x.a && pos <= x.b; })[0];
      var row = spot && rowFor(spot);
      if (!row) return;
      row.hidden = false;
      row.classList.add('tdc-pick-flash');
      setTimeout(function () { row.classList.remove('tdc-pick-flash'); }, 1600);
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      var first = row.querySelector('.tdc-pick-type input') || row.querySelector('[data-pick]');
      if (first && row.querySelector('.tdc-pick-type input') && spot.kind === 'blank') first.focus({ preventScroll: true });
    });
    window.addEventListener('resize', paint);
    paint();
  } else {
    ta.addEventListener('input', fit);
    window.addEventListener('resize', fit);
    fit();
  }
  // ---- A little celebration on each pick (Ryan, 2026-12-14: "an explosion graphic … and an audio
  // byte, like the one on the task manager"). Same chimes and the same Sound on/off (tdc-sound) as
  // Office Tasks; no burst when the device asks for reduced motion.
  var AC = null, lastS = -1;
  function soundOn() { try { return localStorage.getItem('tdc-sound') !== 'off'; } catch (e) { return true; } }
  function primeAudio() { if (!soundOn()) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { AC = null; } }
  function tone(f, t0, dur, type, vol) {
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.18, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  var SOUNDS = [
    function (t) { [523.25, 659.25, 783.99].forEach(function (f, i) { tone(f, t + i * 0.09, 0.35); }); },
    function (t) { tone(1318.5, t, 0.9, 'sine', 0.15); tone(2637, t, 0.6, 'sine', 0.05); },
    function (t) { tone(880, t, 0.12, 'triangle'); tone(1174.66, t + 0.11, 0.2, 'triangle'); },
    function (t) { [1567.98, 2093, 2637, 3135.96].forEach(function (f, i) { tone(f, t + i * 0.05, 0.25, 'sine', 0.08); }); }
  ];
  function chime() {
    // The suite's shared sound (one on/off and volume for every page) when the Dashboard shell has it.
    if (window.TDC && typeof window.TDC.sound === 'function') { window.TDC.sound('chime'); return; }
    if (!soundOn()) return; primeAudio(); if (!AC) return;
    try { var i; do { i = Math.floor(Math.random() * SOUNDS.length); } while (i === lastS); lastS = i; SOUNDS[i](AC.currentTime + 0.02); } catch (e) { /* no sound */ }
  }
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function burst(el) {
    var r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : el;
    if (still || !r || (!r.width && !r.height)) return;
    var box = document.createElement('div');
    box.className = 'tdc-burst'; box.setAttribute('aria-hidden', 'true');
    box.style.left = (r.left + r.width / 2) + 'px'; box.style.top = (r.top + r.height / 2) + 'px';
    for (var k = 0; k < 22; k++) {
      var sp = document.createElement('span');
      var a = (Math.PI * 2 * k) / 22 + Math.random() * 0.3, d = 55 + Math.random() * 55;
      sp.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px'); sp.style.setProperty('--dy', Math.round(Math.sin(a) * d) + 'px');
      sp.className = 'tdc-burst-' + (k % 4);
      box.appendChild(sp);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 850);
  }
  function celebrate(el) { burst(el); chime(); }
  document.addEventListener('pointerdown', primeAudio, { once: true });

  // Deep caries → a liner on that tooth; shallower again → back to no liner if Smart Notes set it (Ryan, 2026-12-14).
  function depthToLiner(row, val) {
    if (row.getAttribute('data-label') !== 'Caries Depth') return;
    var where = row.getAttribute('data-where');
    var liner = [].filter.call(document.querySelectorAll('.tdc-pick[data-label="Liner"]'), function (r) { return r.getAttribute('data-where') === where; })[0];
    if (!liner) return;
    var deep = /deep/i.test(val), now = liner.getAttribute('data-value');
    if (deep && /^no liner$/i.test(now)) {
      if (swap(liner, 'TheraCal LC')) { liner.setAttribute('data-auto', '1'); if (window.TDC && window.TDC.toast) window.TDC.toast('Deep caries' + (where ? ' on ' + where : '') + ': liner set to TheraCal LC.', 'ok'); }
    } else if (!deep && liner.getAttribute('data-auto') === '1' && now === 'TheraCal LC') {
      if (swap(liner, 'no liner')) liner.removeAttribute('data-auto');
    }
  }

  // Wording check: put a suggested fix into the note (Ryan, 2026-12-14).
  function useFix(li) {
    var o = li.getAttribute('data-orig'), f = li.getAttribute('data-fix');
    if (!o || ta.value.indexOf(o) < 0) { if (window.TDC && window.TDC.toast) window.TDC.toast('That part of the note changed. Fix it in the text.', 'warn'); return false; }
    ta.value = ta.value.replace(o, f).replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:])/g, '$1');
    li.remove();
    markDirty(); clearTimeout(timer); refresh(); paint();
    var list = document.querySelector('.tdc-proof-list');
    if (list && !list.children.length) { var card = document.getElementById('proof'); if (card) card.hidden = true; }
    return true;
  }
  var proofCardEl = document.getElementById('proof');
  if (proofCardEl) proofCardEl.addEventListener('click', function (e) {
    var one = e.target.closest('[data-proof-use]');
    if (one) { var at5 = one.getBoundingClientRect(); if (useFix(one.closest('.tdc-proof-item'))) celebrate(at5); return; }
    if (e.target.closest('[data-proof-all]')) {
      var at6 = e.target.closest('[data-proof-all]').getBoundingClientRect();
      [].slice.call(document.querySelectorAll('.tdc-proof-item')).forEach(useFix);
      celebrate(at6);
    }
  });

  // Picked rows hide (Ryan, 2026-12-14); "Show all choices" brings every row back.
  var allBtn = document.getElementById('picks-all');
  var empty = document.getElementById('picks-empty');
  var showAll = false;
  function tidy() {
    var waiting = 0;
    document.querySelectorAll('.tdc-pick').forEach(function (r) {
      var done = r.getAttribute('data-done') === '1';
      if (!done) waiting++;
      r.hidden = done && !showAll;
    });
    if (empty) empty.hidden = waiting > 0;
  }
  // Typed words stay in the box (shown with Show all choices) so a quick edit is one tap.
  function typedDone(row) {
    var btn = row.querySelector('[data-pick-typed]'); if (btn) btn.textContent = 'Change';
    row.querySelectorAll('[data-pick]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
  }
  function markDone(row) {
    markDirty();
    row.setAttribute('data-done', '1');
    var chip = row.querySelector('.tdc-chip');
    if (chip && chip.textContent === 'Needs you') { chip.textContent = 'Filled in'; chip.setAttribute('data-status', 'ok'); }
    tidy();
  }
  if (allBtn) allBtn.addEventListener('click', function () {
    showAll = !showAll;
    allBtn.setAttribute('aria-pressed', showAll ? 'true' : 'false');
    allBtn.textContent = showAll ? 'Hide filled choices' : 'Show all choices (' + allBtn.getAttribute('data-count') + ')';
    tidy();
  });
  // Surfaces: change the planned filling in Open Dental, then the note's "#30 O" and its matrix follow.
  function applySurfaces(row) {
    var sec = document.getElementById('picks');
    var url = sec && sec.getAttribute('data-surfaces-url');
    var tooth = row.getAttribute('data-tooth');
    var picked = [].map.call(row.querySelectorAll('[data-surf][aria-pressed="true"]'), function (b) { return b.getAttribute('data-surf'); }).join('');
    var btn = row.querySelector('[data-surf-apply]');
    if (!url || !picked) { if (window.TDC && window.TDC.toast) window.TDC.toast('Pick at least one surface.', 'warn'); return; }
    if (btn) btn.disabled = true;
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tooth: tooth, surfaces: picked }), credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (window.TDC && window.TDC.toast) window.TDC.toast(j.text, j.ok ? 'ok' : 'warn');
        if (!j.ok) return;
        celebrate(btn);
        var old = row.getAttribute('data-value') || '';
        if (old) {
          var re = new RegExp('#' + tooth + ' ' + old + '(?![A-Za-z])', 'g');
          ta.value = ta.value.replace(re, '#' + tooth + ' ' + j.surfaces);
        }
        row.setAttribute('data-value', j.surfaces);
        row.setAttribute('data-mark', '#' + tooth + ' ' + j.surfaces);
        // The matrix follows the surfaces (one surface: none; M or D: Garrison or Mylar).
        var m = [].filter.call(document.querySelectorAll('.tdc-pick[data-label="Matrix"]'), function (r) { return r.getAttribute('data-where') === '#' + tooth; })[0];
        if (m && j.matrix && m.getAttribute('data-value') !== j.matrix) swap(m, j.matrix);
        clearTimeout(timer); refresh(); paint();
      })
      .catch(function () { if (window.TDC && window.TDC.toast) window.TDC.toast("Couldn't reach Open Dental. Try again.", 'warn'); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  // No buildup needed: the CORE BUILDUP line for that tooth becomes one plain line.
  function noBuildup(row, tooth) {
    var re = new RegExp('^CORE BUILDUP #' + tooth.replace(/[^0-9A-Za-z]/g, '') + ':.*$', 'm');
    if (!re.test(ta.value)) {
      if (window.TDC && window.TDC.toast) window.TDC.toast('The buildup line was edited by hand. Change it in the text.');
      return;
    }
    ta.value = ta.value.replace(re, 'No core buildup needed on #' + tooth + '.');
    paint();
    row.querySelectorAll('[data-pick], [data-nobuildup]').forEach(function (b) { b.setAttribute('aria-pressed', b.hasAttribute('data-nobuildup') ? 'true' : 'false'); });
    markDone(row);
    clearTimeout(timer); refresh();
    var sec = document.getElementById('picks');
    var url = sec && sec.getAttribute('data-remove-url');
    if (!url) return;
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tooth: tooth }), credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (window.TDC && window.TDC.toast) window.TDC.toast(j.text, j.ok ? 'ok' : 'warn'); refresh(); })
      .catch(function () { if (window.TDC && window.TDC.toast) window.TDC.toast("Couldn't reach Open Dental. Take the buildup off in Open Dental, then tap Redo from chart.", 'warn'); });
  }
  document.querySelectorAll('.tdc-pick').forEach(function (row) {
    row.addEventListener('click', function (e) {
      var sb = e.target.closest('[data-surf]');
      if (sb) { sb.setAttribute('aria-pressed', sb.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); return; }
      if (e.target.closest('[data-surf-apply]')) { applySurfaces(row); return; }
      var nb = e.target.closest('[data-nobuildup]');
      if (nb) { var at4 = nb.getBoundingClientRect(); noBuildup(row, nb.getAttribute('data-nobuildup')); celebrate(at4); return; }
      var b = e.target.closest('[data-pick]');
      if (b) { var at = b.getBoundingClientRect(); if (swap(row, b.getAttribute('data-pick'))) { celebrate(at); depthToLiner(row, b.getAttribute('data-pick')); } return; }
      if (e.target.closest('[data-pick-typed]')) {
        var input = row.querySelector('.tdc-pick-type input');
        var v = input && input.value.trim();
        var at2 = e.target.closest('[data-pick-typed]').getBoundingClientRect();
        if (v && swap(row, v)) { typedDone(row); celebrate(at2); }
      }
    });
    var input = row.querySelector('.tdc-pick-type input');
    if (input) input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var at3 = input.getBoundingClientRect(); var v = input.value.trim(); if (v && swap(row, v)) { typedDone(row); celebrate(at3); } }
    });
  });
})();
