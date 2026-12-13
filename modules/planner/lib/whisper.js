'use strict';
// The office mic: speech to text on the office server with whisper.cpp, so no audio leaves
// the building. whisper-server runs as a child process inside this container on
// 127.0.0.1:3110 (only this module can reach it). Off until the owner switches it on in
// Settings, which downloads the chosen model once into /config/models (checked by SHA-256).
//
// Audio is never written to disk or logged: the browser sends it, it is passed straight to
// whisper-server, and only the text comes back. whisper-server's own output is discarded,
// because it can contain the transcript.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawn: realSpawn } = require('node:child_process');

const HF = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
const MODELS = {
  fast: { file: 'ggml-base.en-q5_1.bin', sha256: '4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f', mb: 60, label: 'Fast (60 MB download)' },
  accurate: { file: 'ggml-small.en-q5_1.bin', sha256: 'bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30', mb: 190, label: 'Accurate (190 MB download)' },
};
const MIC_CHOICES = ['off', 'fast', 'accurate'];
// At most 3 minutes of 16 kHz mono 16-bit audio per recording, and 2 at a time.
const MAX_AUDIO_SECONDS = 180;
const MAX_AUDIO_BYTES = 44 + MAX_AUDIO_SECONDS * 16000 * 2 + 64 * 1024;
const MAX_AT_ONCE = 2;
const THREAD_CHOICES = [2, 4, 8, 12];
const SAMPLE = process.env.WHISPER_SAMPLE_WAV || '/usr/local/share/whisper/sample.wav'; // whisper.cpp's public sample (11 s)

function defaultThreads() {
  // Share the office server: at most half its cores, and no more than 8.
  return Math.max(1, Math.min(8, Math.floor((os.cpus().length || 2) / 2)));
}

function isWav(buf) {
  return Buffer.isBuffer(buf) && buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE';
}

function createWhisper({
  dir, bin = process.env.WHISPER_BIN || '/usr/local/bin/whisper-server', binArgs = [], port = Number(process.env.WHISPER_PORT || 3110),
  threads = Number(process.env.WHISPER_THREADS || 0) || defaultThreads(), fetch = globalThis.fetch,
  spawn = realSpawn, log = () => {}, now = () => Date.now(), modelUrl = (m) => HF + m.file, models = MODELS,
  // external: the speech server is the suite's own `speech` part (services/speech, CONTRACT §1,
  // 127.0.0.1:3110), not a child of this process.
  external = false, externalPollMs = 1000, externalWaitPolls = 1800,
}) {
  const state = { choice: 'off', status: 'off', progress: 0, error: '', model: null };
  let busy = 0;
  let child = null;
  let stopping = false;
  let restarts = 0;
  let wanted = 'off';
  let job = Promise.resolve();
  const url = `http://127.0.0.1:${port}`;

  const set = (patch) => Object.assign(state, patch);
  /** external: copy the speech service's status (download progress, ready, error). */
  async function refresh() {
    try {
      const h = await (await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) })).json();
      set({ status: h.status, progress: h.progress || 0, model: h.model || null, error: h.error || '', choice: h.choice || state.choice });
      if (THREAD_CHOICES.includes(Number(h.threads))) threads = Number(h.threads);
      return h;
    } catch { if (state.status === 'ready') set({ status: 'error', error: 'The office speech service isn\'t answering.' }); return null; }
  }
  const binaryThere = () => { try { fs.accessSync(bin, fs.constants.X_OK); return true; } catch { return false; } };
  const modelPath = (m) => path.join(dir, m.file);

  async function sha256File(file) {
    const h = crypto.createHash('sha256');
    await new Promise((res, rej) => fs.createReadStream(file).on('data', (c) => h.update(c)).on('end', res).on('error', rej));
    return h.digest('hex');
  }

  async function download(m) {
    const final = modelPath(m);
    if (fs.existsSync(final)) return final;
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${final}.part`;
    set({ status: 'downloading', progress: 0 });
    const res = await fetch(modelUrl(m), { redirect: 'follow' });
    if (!res.ok || !res.body) throw new Error(`The speech model couldn't be downloaded (${res.status}).`);
    const total = Number(res.headers.get('content-length')) || m.mb * 1024 * 1024;
    const h = crypto.createHash('sha256');
    const out = fs.createWriteStream(tmp);
    let got = 0;
    try {
      for await (const chunk of res.body) {
        h.update(chunk); got += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        set({ progress: Math.min(99, Math.round((got / total) * 100)) });
      }
      // Wait for 'close', not just 'finish': Windows can't delete a file that is still open.
      await new Promise((r, j) => { out.once('close', r); out.once('error', j); out.end(); });
    } catch (e) {
      await new Promise((r) => { if (out.closed) r(); else { out.once('close', r); out.destroy(); } });
      try { fs.unlinkSync(tmp); } catch { /* gone */ }
      throw e;
    }
    if (h.digest('hex') !== m.sha256) { try { fs.unlinkSync(tmp); } catch { /* gone */ } throw new Error('The downloaded speech model failed its check, so it was thrown away. Try again.'); }
    fs.renameSync(tmp, final);
    log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'mic-model', model: m.file, mb: Math.round(got / 1048576) }));
    return final;
  }

  async function waitReady(ms = 60000) {
    const end = now() + ms;
    while (now() < end) {
      if (!child) throw new Error('The speech server stopped while starting.');
      try { const r = await fetch(`${url}/`, { signal: AbortSignal.timeout(1000) }); if (r.status < 500) return; } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('The speech server took too long to start.');
  }

  function startChild(file) {
    stopping = false;
    // stdio ignored: whisper-server prints what it heard.
    child = spawn(bin, [...binArgs, '-m', file, '--host', '127.0.0.1', '--port', String(port), '-t', String(threads), '-l', 'en', '-nt'], { stdio: 'ignore' });
    const me = child;
    me.on('exit', (code, signal) => {
      if (child === me) child = null;
      if (stopping || wanted === 'off') return;
      log(JSON.stringify({ time: new Date(now()).toISOString(), event: 'mic-server-exit', code, signal }));
      set({ status: 'error', error: 'The speech server stopped. It will be restarted.' });
      if (restarts++ < 5) setTimeout(() => { if (wanted !== 'off' && !child) apply(wanted); }, Math.min(60000, 2000 * restarts)).unref();
    });
    me.on('error', () => { /* handled by exit */ });
  }

  function stopChild() {
    stopping = true;
    if (child) { try { child.kill('SIGTERM'); } catch { /* gone */ } child = null; }
  }

  /** Switch to off, fast or accurate. Resolves when done (ready, off or error). */
  function apply(choice, opts = {}) {
    if (THREAD_CHOICES.includes(Number(opts.threads))) threads = Number(opts.threads);
    wanted = MIC_CHOICES.includes(choice) ? choice : 'off';
    // Show "starting" at once, so Settings can follow along while the work runs.
    if (wanted !== 'off') set({ choice: wanted, status: 'starting', error: '' });
    job = job.then(async () => {
      const c = wanted;
      if (external) {
        // The suite's speech service (services/speech, 127.0.0.1:3110) does the work: tell it
        // the choice, then follow its download and start-up until it is ready, off or failed.
        set({ choice: c, error: '', progress: 0 });
        try {
          const r = await fetch(`${url}/model`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ choice: c, threads }), signal: AbortSignal.timeout(5000) });
          if (!r.ok) throw new Error(String(r.status));
          for (let i = 0; i < externalWaitPolls; i++) {
            if (wanted !== c) return;
            const h = await refresh();
            if (!h || ['ready', 'off', 'error'].includes(h.status)) break;
            await new Promise((res) => setTimeout(res, externalPollMs));
          }
        } catch {
          set({ status: 'error', error: 'The office speech service isn\'t answering. Check that the speech part is running (TrueNAS → Apps → dental-office-suite), then try again.' });
        }
        return;
      }
      stopChild();
      set({ choice: c, error: '', progress: 0, model: null });
      if (c === 'off') { set({ status: 'off' }); return; }
      if (!binaryThere()) { set({ status: 'error', error: 'This copy of Treatment Planner has no speech server. Update the Treatment Planner container (TrueNAS → Apps → dental-office-suite → Update), then switch the mic on again.' }); return; }
      const m = models[c];
      try {
        const file = await download(m);
        if (wanted !== c) return;
        set({ status: 'starting', progress: 100, model: m.file });
        startChild(file);
        await waitReady();
        set({ status: 'ready' });
        restarts = 0;
      } catch (e) {
        stopChild();
        set({ status: 'error', error: String(e.message || e).slice(0, 300) });
      }
    });
    return job;
  }

  /** WAV audio in, text out. Nothing is kept. */
  // live: a short piece sent while the person is still talking (words shown as they speak).
  // It only runs when nothing else is being turned into text, so a finished recording
  // never waits behind live words; a busy mic just skips one live update.
  async function transcribe(wav, { prompt = '', live = false } = {}) {
    if (external && state.status !== 'ready') await refresh();
    if (state.status !== 'ready') throw Object.assign(new Error('The office mic isn\'t ready.'), { status: 503 });
    if (!isWav(wav)) throw Object.assign(new Error('Not a WAV recording.'), { status: 400 });
    if (live && busy > 0) throw Object.assign(new Error('Busy; live words skipped once.'), { status: 429 });
    if (busy >= MAX_AT_ONCE) throw Object.assign(new Error('The office mic is busy with two other recordings. Try again in a few seconds.'), { status: 429 });
    busy++;
    try { return await run(wav, prompt); } finally { busy--; }
  }

  async function run(wav, prompt) {
    if (external) {
      const r = await fetch(`${url}/transcribe`, { method: 'POST', body: wav, headers: { 'content-type': 'audio/wav', 'x-prompt': encodeURIComponent(String(prompt).slice(0, 800)) }, signal: AbortSignal.timeout(120000) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(out.error || `The speech service answered ${r.status}.`), { status: r.status === 429 ? 429 : 502 });
      return { text: String(out.text || '').replace(/\s+/g, ' ').replace(/\[BLANK_AUDIO\]/gi, '').trim(), seconds: out.seconds };
    }
    const fd = new FormData();
    fd.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
    fd.append('temperature', '0');
    fd.append('response_format', 'json');
    if (prompt) fd.append('prompt', String(prompt).slice(0, 800));
    const started = now();
    const r = await fetch(`${url}/inference`, { method: 'POST', body: fd, signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw Object.assign(new Error(`The speech server answered ${r.status}.`), { status: 502 });
    const out = await r.json();
    const text = String(out.text || '').replace(/\s+/g, ' ').replace(/\[BLANK_AUDIO\]/gi, '').trim();
    return { text, seconds: Math.round((now() - started) / 100) / 10 };
  }

  /** Settings → Test: the built-in sample clip (no patient audio), timed. */
  async function test() {
    if (external) {
      if (state.status !== 'ready') await refresh();
      if (state.status !== 'ready') throw Object.assign(new Error('The office mic isn\'t ready.'), { status: 503 });
      const r = await fetch(`${url}/test`, { method: 'POST', signal: AbortSignal.timeout(120000) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(out.error || `The speech service answered ${r.status}.`), { status: 502 });
      return out;
    }
    let wav;
    try { wav = fs.readFileSync(SAMPLE); } catch { throw Object.assign(new Error('The test recording is missing from this copy of Treatment Planner.'), { status: 500 }); }
    const audioSeconds = Math.round(((wav.length - 44) / 32000) * 10) / 10;
    const out = await transcribe(wav, { prompt: 'Speech.' });
    return { ...out, audioSeconds };
  }

  return {
    apply, transcribe, test,
    status: () => ({ ...state, threads, binary: external || binaryThere(), external }),
    refresh,
    stop() { wanted = 'off'; stopChild(); },
  };
}

module.exports = { createWhisper, MODELS, MIC_CHOICES, THREAD_CHOICES, MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, isWav };
