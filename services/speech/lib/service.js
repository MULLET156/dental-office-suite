'use strict';
// The suite's speech service (CONTRACT §1 `speech`, 127.0.0.1:3110): the office mic's speech to
// text for Treatment Planner and Smart Notes. It never stores or logs audio or text.
//
//   GET  /health      { ok, version, choice, status, progress, model, threads, error }
//   POST /model       JSON { choice: "off"|"fast"|"accurate", threads? }: switch (downloads the
//                     model once, in the background); answers the new status at once
//   POST /transcribe  WAV audio (16 kHz mono) as the body, optional `X-Prompt` header
//                     (URL-encoded words to expect) → { text, seconds }
//   POST /test        the built-in sample clip (no patient audio) → { text, seconds, audioSeconds }
//
// It listens on 127.0.0.1 only: only programs on the office server reach it.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { MIC_CHOICES, THREAD_CHOICES, MAX_AUDIO_BYTES } = require('./engine');

function createService({ engine, dataDir, version = '0.0.0', log = (l) => console.log(l), now = () => Date.now() }) {
  const settingsFile = path.join(dataDir, 'settings.json');
  const saved = () => { try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')); } catch { return { choice: 'off' }; } };
  const save = (s) => { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(`${settingsFile}.tmp`, JSON.stringify(s)); fs.renameSync(`${settingsFile}.tmp`, settingsFile); };
  const event = (e, extra = {}) => log(JSON.stringify({ time: new Date(now()).toISOString(), event: e, ...extra }));

  const health = () => {
    const s = engine.status();
    return { ok: true, version, choice: s.choice, status: s.status, progress: s.progress, model: s.model, threads: s.threads, error: s.error || '' };
  };
  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const readBody = (req, max) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { reject(Object.assign(new Error('Too long: at most 3 minutes of audio.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

  function apply(choice, threads) {
    const c = MIC_CHOICES.includes(choice) ? choice : 'off';
    const t = THREAD_CHOICES.includes(Number(threads)) ? Number(threads) : null;
    save({ choice: c, threads: t });
    event('model', { choice: c, threads: t });
    engine.apply(c, { threads: t }); // in the background
  }

  async function handle(req, res) {
    const p = new URL(req.url, 'http://x').pathname;
    // Path only in the log: never a body, header value or query string.
    try {
      if ((p === '/health' || p === '/') && req.method === 'GET') return json(res, 200, health());
      if (p === '/model' && req.method === 'POST') {
        let body = {};
        try { body = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}'); } catch { return json(res, 400, { error: 'Send JSON: { "choice": "off", "fast" or "accurate" }.' }); }
        if (!MIC_CHOICES.includes(body.choice)) return json(res, 400, { error: 'choice must be off, fast or accurate.' });
        apply(body.choice, body.threads);
        return json(res, 202, health());
      }
      if (p === '/transcribe' && req.method === 'POST') {
        const wav = await readBody(req, MAX_AUDIO_BYTES);
        let prompt = '';
        try { prompt = decodeURIComponent(String(req.headers['x-prompt'] || '')).slice(0, 800); } catch { prompt = ''; }
        const out = await engine.transcribe(wav, { prompt });
        event('transcribe', { kb: Math.round(wav.length / 1024), seconds: out.seconds });
        return json(res, 200, out);
      }
      if (p === '/test' && req.method === 'POST') {
        const out = await engine.test();
        event('test', { seconds: out.seconds, threads: engine.status().threads, model: engine.status().model });
        return json(res, 200, out);
      }
      return json(res, 404, { error: 'Not found' });
    } catch (e) {
      return json(res, e.status || 500, { error: String(e.message || e).slice(0, 300) });
    }
  }

  return {
    handle,
    health,
    /** At start: switch to the choice saved last time. */
    resume() { const s = saved(); if (s.choice && s.choice !== 'off') engine.apply(s.choice, { threads: s.threads }); },
    listen(port, host = '127.0.0.1') {
      const server = http.createServer((req, res) => { handle(req, res); });
      return new Promise((r) => server.listen(port, host, () => r(server)));
    },
  };
}

module.exports = { createService };
