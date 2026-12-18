/* Treatment Planner page script. No inline scripts (CONTRACT §6).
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
    if (confirmBtn && confirmBtn.disabled) {
      draftForm.addEventListener('input', function () { setStatus('confirm-status', 'Tap Save changes to check the lines again.'); });
    }

    // "New plan name" only when "A new named plan" is chosen.
    var target = document.getElementById('target-select');
    var heading = document.getElementById('heading-field');
    function syncTarget() { if (target && heading) heading.hidden = target.value !== 'new'; }
    if (target) { target.addEventListener('change', syncTarget); syncTarget(); }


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

    // Live words (Ryan, 2026-12-14: in the box itself): while listening, the words said so far
    // appear in the dictation box where the cursor was, a second or two behind, with "…" after
    // the part that is still a guess. The recording is cut into pieces of about 10 seconds at a
    // quiet moment; each finished piece becomes settled text. At Stop the guess is replaced by
    // the final text of the last piece. The box can't be typed in while listening.
    var live = true;
    var LIVE_EVERY = 1500; var PIECE = 10; // ms between updates; seconds per piece
    var showLive = function (r, tail) {
      var words = (r.done.join(' ') + ' ' + (tail || '')).replace(/\s+/g, ' ').trim();
      var add = words ? (r.before && !/\s$/.test(r.before) ? ' ' : '') + words + (tail ? ' …' : '') : '';
      box.value = r.before + add + r.after;
      box.selectionStart = box.selectionEnd = (r.before + add).length;
    };
    var endLive = function (r) {
      box.readOnly = false; box.classList.remove('tdc-dictation-live');
      box.value = r.before + r.after; // the final text goes in with insert(), at the same spot
      box.selectionStart = box.selectionEnd = r.before.length;
    };
    var quietCut = function (r, end) {
      // The quietest chunk in the last 2 seconds before `end`, so a word isn't cut in two.
      var per = 4096 / r.ctx.sampleRate; var back = Math.max(r.from + 1, end - Math.ceil(2 / per));
      var best = end, low = Infinity;
      for (var i = back; i < end; i++) { if (r.rms[i] < low) { low = r.rms[i]; best = i + 1; } }
      return best;
    };
    var liveTick = function (r) {
      if (!live || r.busy || rec !== r) return;
      var end = r.chunks.length; var secs = (end - r.from) * 4096 / r.ctx.sampleRate;
      if (secs < 1) return;
      var closing = secs >= PIECE; var to = closing ? quietCut(r, end) : end;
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
      // Pieces already turned into text are kept; only the rest is sent now.
      var done = r.done.join(' ');
      var wav = toWav(r.chunks, r.ctx.sampleRate, r.from, r.chunks.length); r.chunks = []; r.rms = []; r.ctx.close();
      var finish = function (text, seconds) {
        endLive(r);
        var all = (done + ' ' + (text || '')).replace(/\s+/g, ' ').trim();
        if (secondsInput) secondsInput.value = String((Number(secondsInput.value) || 0) + (Number(seconds) || 0));
        insert(all);
        say(all ? 'Added. Check it, then tap Draft.' : 'Nothing was heard. Try again a little closer to the mic.');
        micBtn.disabled = false;
      };
      if (wav.size < 16000) {
        if (done) { finish('', 0); return; }
        endLive(r);
        say('That was too short. Tap and speak again.'); return;
      }
      micBtn.disabled = true; say('Turning speech into text…');
      fetch(micBtn.getAttribute('data-url'), { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav, credentials: 'same-origin' })
        .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, j: j }; }); })
        .then(function (r2) {
          if (!r2.ok) {
            // Keep what was already turned into text rather than lose it.
            if (done) { finish('', 0); say('Added what was heard before the end (' + (r2.j.error || 'the last part failed') + ').'); return; }
            endLive(r); say(r2.j.error || 'Speech to text failed.'); micBtn.disabled = false; return;
          }
          finish(r2.j.text, r2.j.seconds);
        })
        .catch(function () {
          if (done) { finish('', 0); say('Added what was heard; the office server could not be reached for the last part.'); return; }
          endLive(r); say('The office server could not be reached. Try again.'); micBtn.disabled = false;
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
        // Where the words go: at the cursor, as with typing.
        var at = box.selectionStart == null ? box.value.length : box.selectionStart;
        var to2 = box.selectionEnd == null ? at : box.selectionEnd;
        r.before = box.value.slice(0, at); r.after = box.value.slice(to2);
        box.readOnly = true; box.classList.add('tdc-dictation-live');
        r.liveTick = setInterval(function () { liveTick(r); }, LIVE_EVERY);
      }).catch(function () { say('The microphone wasn\'t allowed. Allow it in the browser\'s address bar, then try again.'); });
    });
    window.addEventListener('pagehide', function () { if (rec) { clearInterval(rec.tick); clearInterval(rec.liveTick); box.readOnly = false; rec.stream.getTracks().forEach(function (t) { t.stop(); }); rec = null; } });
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

// ---- Exam note beside the plan (2026-12-13): rebuilt from the lines as they are edited.
(function () {
  var out = document.getElementById('exam-note');
  var form = document.getElementById('draft-form');
  if (!out || !form || !window.TDCExamNote) return;
  var empty = out.textContent;
  function field(row, suffix) { return row.querySelector('[name$=".' + suffix + '"]'); }
  function chosen(sel) { return sel && sel.value && sel.value !== '0' ? sel.options[sel.selectedIndex].text : ''; }
  function rebuild() {
    var lines = [];
    form.querySelectorAll('[data-note]').forEach(function (row) {
      var m;
      try { m = JSON.parse(row.getAttribute('data-note')); } catch (e) { return; }
      var code = field(row, 'procCode');
      if (code) {
        var c = code.value.trim().toUpperCase();
        if (c !== m.code) { m.code = c; m.descript = ''; }
        var t = field(row, 'tooth'); if (t) m.tooth = t.value.trim().toUpperCase();
        var s = field(row, 'surfaces'); if (s) m.surfaces = s.value.trim().toUpperCase();
        var r = field(row, 'toothRange'); if (r && r.type !== 'hidden') m.range = r.value.trim();
        var p = field(row, 'priorityDefNum'); if (p && p.tagName === 'SELECT') m.priority = chosen(p);
        var d = field(row, 'dxDefNum'); if (d && d.tagName === 'SELECT') m.dx = chosen(d);
        var w = field(row, 'reason'); if (w && w.type !== 'hidden') m.reason = w.value.trim();
        var v = field(row, 'visit'); if (v && v.type !== 'hidden') m.visit = Number(v.value) || 0;
        var o = field(row, 'option'); if (o) m.optionB = o.value === 'B';
        var on = field(row, 'on'); if (on) m.off = !on.checked;
      }
      lines.push(m);
    });
    var sum = form.querySelector('[name="summary"]');
    var ex = {};
    try { ex = JSON.parse(out.getAttribute('data-existing') || '{}'); } catch (e) { ex = {}; }
    out.textContent = window.TDCExamNote.build(lines, { summary: sum ? sum.value : '', existing: ex }) || empty;
  }
  form.addEventListener('input', rebuild);
  form.addEventListener('change', rebuild);

  var copy = document.getElementById('exam-copy');
  var status = document.getElementById('exam-copy-status');
  if (copy) copy.addEventListener('click', function () {
    var text = out.textContent;
    var done = function () { if (status) status.textContent = 'Copied. Paste it into the visit note in Smart Notes.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { selectIt(); });
    } else selectIt();
    function selectIt() {
      var range = document.createRange(); range.selectNodeContents(out);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      if (status) status.textContent = 'Selected: press Ctrl+C to copy.';
    }
  });
})();

// ---- Draft lines (Ryan, 2026-12-15): values are plain text; tap one to change it, ⋯ shows the rest.
(function () {
  var form = document.getElementById('draft-form');
  if (!form) return;
  function shown(ed) {
    var bub = ed.querySelector('.tdc-bubbles + input[type="hidden"]');
    if (bub) return bub.value.trim();
    var c = ed.querySelector('input:not([type="hidden"]):not([type="checkbox"]), select');
    if (!c) return '';
    if (c.tagName === 'SELECT') return c.value && c.value !== '0' ? c.options[c.selectedIndex].text : '';
    return c.value.trim();
  }
  function label(ed) {
    var name = (ed.querySelector('.tdc-ed-name') || {}).textContent || '';
    var v = shown(ed);
    if (!v && (name === 'surfaces')) return { need: 'Pick surfaces' };
    if (!v && name === 'teeth') return { need: 'Which teeth?' };
    if (!v && (name === 'arch' || name === 'quadrant' || name === 'sextant')) return { need: name === 'arch' ? 'Max or Mand?' : 'Which?' };
    if (!v) return { add: '+ ' + (name === 'plan or Option B' ? 'Option B' : name) };
    if (name === 'priority') return { text: 'Priority ' + v };
    if (name === 'tooth') return { text: '#' + v.toUpperCase() };
    if (name === 'teeth') return { text: '#' + v };
    if (name === 'visit') return { text: 'visit ' + v };
    if (name === 'plan or Option B') return v === 'Plan' ? { add: '+ Option B' } : { text: 'Option B' };
    if (name === 'code') return { code: v.toUpperCase() };
    if (name === 'surfaces') return v ? { text: v.toUpperCase() } : { need: 'Pick surfaces' };
    if (name === 'arch') return { text: { U: 'Max', L: 'Mand' }[v] || v };
    if (name === 'sextant') return { text: 'Sextant ' + v };
    if (name === 'quadrant') return { text: v };
    if (name === 'teeth') return v ? { text: '#' + v } : { need: 'Which teeth?' };
    return { text: v.length > 50 ? v.slice(0, 49) + '…' : v };
  }
  function close(ed) {
    var btn = ed.querySelector('.tdc-ed-val');
    var ctl = ed.querySelector('.tdc-ed-ctl');
    if (!btn || !ctl) return;
    var l = label(ed);
    btn.textContent = '';
    if (l.need) { var nd = document.createElement('span'); nd.className = 'tdc-ed-need'; nd.textContent = l.need; btn.appendChild(nd); }
    else if (l.add) { var s = document.createElement('span'); s.className = 'tdc-ed-add'; s.textContent = l.add; btn.appendChild(s); }
    else if (l.code) { var b = document.createElement('b'); b.className = 'tdc-mono'; b.textContent = l.code; btn.appendChild(b); }
    else btn.textContent = l.text;
    ctl.hidden = true; btn.hidden = false;
  }
  // Bubbles (Ryan, 2026-12-16): surfaces toggle (several), arch or quadrant pick one; the code
  // follows the surfaces like Open Dental's auto codes. Diagnosis chips set the diagnosis in one tap.
  function changed(ed) {
    ed.classList.remove('is-guess', 'is-check');
    var h = ed.querySelector('.tdc-bubbles + input[type="hidden"], select');
    if (h) h.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function followCode(ln) {
    var P = window.TDCPredict;
    if (!P || !ln) return;
    var code = ln.querySelector('input[name$=".procCode"]');
    var surf = ln.querySelector('input[name$=".surfaces"]');
    var tooth = ln.querySelector('input[name$=".tooth"]');
    if (!code || !surf || !tooth) return;
    var want = P.autoCode(code.value, surf.value, tooth.value);
    if (want === code.value.toUpperCase()) return;
    code.value = want;
    var ced = code.closest('.tdc-ed');
    if (ced) { close(ced); ced.classList.add('is-guess'); }
    var nm = ln.querySelector('.tdc-ln-name');
    if (nm) nm.textContent = 'name shows after Save';
  }
  form.addEventListener('click', function (e) {
    var bubble = e.target.closest('.tdc-bubble[data-v]');
    if (bubble) {
      var box = bubble.closest('.tdc-bubbles');
      var input = box.nextElementSibling;
      var multi = box.getAttribute('data-bubbles') === 'multi';
      var on = bubble.getAttribute('aria-pressed') !== 'true';
      if (!multi) box.querySelectorAll('.tdc-bubble').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      bubble.setAttribute('aria-pressed', on ? 'true' : 'false');
      var picked = [];
      box.querySelectorAll('.tdc-bubble').forEach(function (b) { if (b.getAttribute('aria-pressed') === 'true') picked.push(b.getAttribute('data-v')); });
      var sep = box.getAttribute('data-sep');
      if (sep) picked.sort(function (a, b) { return Number(a) - Number(b) || (a < b ? -1 : 1); });
      input.value = picked.join(sep || '');
      var bed = box.closest('.tdc-ed');
      changed(bed);
      if (multi) followCode(box.closest('.tdc-ln'));
      else close(bed);
      return;
    }
    var chip = e.target.closest('.tdc-bubble[data-dx]');
    if (chip) {
      var ded = chip.closest('.tdc-ed');
      var sel = ded.querySelector('select');
      if (sel) sel.value = chip.getAttribute('data-dx');
      changed(ded);
      close(ded);
      return;
    }
    var val = e.target.closest('.tdc-ed-val');
    if (val) {
      var ed = val.closest('.tdc-ed');
      val.hidden = true;
      var ctl = ed.querySelector('.tdc-ed-ctl'); ctl.hidden = false;
      var c = ctl.querySelector('input, select'); if (c) { c.focus(); if (c.select && c.tagName === 'INPUT') c.select(); }
      return;
    }
    var more = e.target.closest('.tdc-ln-more');
    if (more) {
      var ln = more.closest('.tdc-ln');
      ln.querySelectorAll('.tdc-ed[data-more]').forEach(function (x) { x.hidden = false; x.removeAttribute('data-more'); });
      more.hidden = true;
      var first = ln.querySelector('.tdc-ed:not(.is-check) .tdc-ed-val');
      if (first) first.focus();
    }
  });
  // Leaving a field shows it as text again (unless it still needs checking and is empty).
  form.addEventListener('focusout', function (e) {
    var ed = e.target.closest && e.target.closest('.tdc-ed');
    if (!ed || !e.target.matches('input, select, button.tdc-bubble')) return;
    setTimeout(function () {
      if (ed.contains(document.activeElement)) return;
      if (ed.classList.contains('is-check') && !shown(ed)) return;
      ed.classList.remove('is-check');
      close(ed);
    }, 0);
  });
  // A value someone changed is theirs now, not a guess. Fixing a line by tapping lets Confirm be
  // tried at once: the server checks every line again and says what's still missing.
  form.addEventListener('change', function (e) {
    var ed = e.target.closest && e.target.closest('.tdc-ed');
    if (ed && e.isTrusted) ed.classList.remove('is-guess');
    var ln = e.target.closest && e.target.closest('.tdc-ln');
    if (ln && !ln.querySelector('.tdc-ed.is-check')) {
      var pr = ln.querySelector('.tdc-ln-problems'); if (pr) pr.hidden = true;
      var fl = ln.querySelector('.tdc-ln-flag'); if (fl) fl.hidden = true;
    }
    var cb = document.getElementById('confirm-btn');
    if (cb && cb.disabled && !form.querySelector('.tdc-ed.is-check')) cb.disabled = false;
  });
  form.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.closest && e.target.closest('.tdc-ed') && e.target.tagName === 'INPUT') {
      e.preventDefault(); e.target.blur();
    }
    if (e.key === 'Escape' && e.target.closest && e.target.closest('.tdc-ed')) e.target.blur();
  });
  // A ⋯ button with nothing more to show is hidden.
  form.querySelectorAll('.tdc-ln').forEach(function (ln) {
    var more = ln.querySelector('.tdc-ln-more');
    if (more && !ln.querySelector('.tdc-ed[data-more]')) more.hidden = true;
  });
})();

// ---- Order of treatment (Ryan, 2026-12-15): drag teeth and visits; each drop saves.
(function () {
  var list = document.getElementById('order-list');
  var field = document.getElementById('order-field');
  var go = document.getElementById('order-submit');
  var form = document.getElementById('draft-form');
  if (!list || !field || !go || !form) return;
  list.addEventListener('tdc-sorted', function (e) {
    field.value = (e.detail && e.detail.order || []).join(',');
    if (form.requestSubmit) form.requestSubmit(go); else go.click();
  });
  var add = document.getElementById('order-add-visit');
  var n = list.querySelectorAll('.tdc-ord-visit').length;
  if (add) add.addEventListener('click', function () {
    n += 1;
    var li = document.createElement('li');
    li.className = 'tdc-ord-visit';
    li.setAttribute('data-tdc-sort', 'visit-new-' + n);
    var g = document.createElement('button');
    g.type = 'button'; g.className = 'tdc-grip'; g.setAttribute('aria-label', 'Drag to reorder Visit ' + n);
    var s = document.createElement('span'); s.textContent = 'Visit ' + n;
    var h = document.createElement('span'); h.className = 'tdc-muted'; h.textContent = 'drag teeth under it';
    li.appendChild(g); li.appendChild(s); li.appendChild(h);
    list.appendChild(li);
    if (window.TDC && window.TDC.sortable) window.TDC.sortable(list);
    g.focus();
  });
})();
