'use strict';
// The office mic through the suite's speech service (services/speech, 127.0.0.1:3110):
// the choice is passed on, its download is followed, audio goes there and text comes back.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const { createWhisper } = require('../lib/whisper');

function fakeSpeech(t) {
  const st = { choice: 'off', status: 'off', progress: 0, model: null, threads: 2, error: '', polls: 0, got: null, prompt: null };
  const srv = http.createServer((req, res) => {
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      const body = Buffer.concat(chunks);
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url === '/health') { st.polls++; if (st.status === 'starting' && st.polls > 2) Object.assign(st, { status: 'ready', progress: 100, model: 'fast.bin' }); return send(200, { ok: true, ...st }); }
      if (req.url === '/model') { const b = JSON.parse(body); Object.assign(st, { choice: b.choice, status: b.choice === 'off' ? 'off' : 'starting', progress: 40, threads: b.threads || 2 }); st.polls = 0; return send(202, { ok: true, ...st }); }
      if (req.url === '/transcribe') { st.got = body.length; st.prompt = decodeURIComponent(req.headers['x-prompt'] || ''); return send(200, { text: ' Crown  on thirty. [BLANK_AUDIO]', seconds: 0.4 }); }
      if (req.url === '/test') return send(200, { text: 'And so my fellow Americans', seconds: 1.2, audioSeconds: 11 });
      send(404, {});
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => { t.after(() => srv.close()); r({ st, port: srv.address().port }); }));
}
const wav = () => { const b = Buffer.alloc(100); b.write('RIFF', 0); b.write('WAVE', 8); return b; };

test('speech service: switching on passes the choice, follows the start-up, then transcribes and tests there', async (t) => {
  const { st, port } = await fakeSpeech(t);
  const mic = createWhisper({ dir: os.tmpdir(), port, external: true, externalPollMs: 10 });
  await mic.apply('fast', { threads: 4 });
  assert.equal(st.choice, 'fast');
  assert.equal(st.threads, 4);
  assert.equal(mic.status().status, 'ready');
  assert.equal(mic.status().model, 'fast.bin');
  const out = await mic.transcribe(wav(), { prompt: 'CEREC, Septocaine' });
  assert.deepEqual(out, { text: 'Crown on thirty.', seconds: 0.4 });
  assert.equal(st.got, 100);
  assert.equal(st.prompt, 'CEREC, Septocaine');
  assert.equal((await mic.test()).audioSeconds, 11);
  await mic.apply('off');
  assert.equal(st.choice, 'off');
  assert.equal(mic.status().status, 'off');
});

test('speech service not running: a plain message, and transcribe says the mic is not ready', async () => {
  const mic = createWhisper({ dir: os.tmpdir(), port: 9, external: true, externalPollMs: 10 });
  await mic.apply('fast');
  assert.equal(mic.status().status, 'error');
  assert.match(mic.status().error, /speech service isn't answering/);
  await assert.rejects(mic.transcribe(wav()), /isn't ready/);
});
