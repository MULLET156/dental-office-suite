'use strict';
// Talking to Claude: model names, streamed answers, and plain reasons when it fails. No real key or call.
const test = require('node:test'); const assert = require('node:assert/strict'); const { createClaude, modelId } = require('../lib/claude'); const { start, WHO } = require('./helpers');
const sse = (events, size = 37) => { const b = Buffer.from(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')); return new Response(new ReadableStream({ start(c) { for (let i = 0; i < b.length; i += size) c.enqueue(b.subarray(i, i + size)); c.close(); } }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } }); };
const claude = (f) => { const sent = []; return { sent, ...createClaude({ apiKey: 'made-up', fetch: async (u, o) => { sent.push(JSON.parse(o.body)); return f(); } }) }; }; const ASK = { messages: [{ role: 'user', content: 'x' }], tools: [] };
const notFound = () => new Response(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'model: Opus9' } }), { status: 404, headers: { 'content-type': 'application/json' } });
test('model names as people type them', () => {
  for (const s of ['Opus5.6', 'opus 5.6', 'Claude Opus 5.6', 'claude-opus-5-6', ' CLAUDE-OPUS-5.6 ']) assert.equal(modelId(s), 'claude-opus-5-6', s); assert.equal(modelId('Sonnet 5.6'), 'claude-sonnet-5-6'); assert.equal(modelId(''), ''); assert.equal(modelId('claude-haiku-4-5-20251001'), 'claude-haiku-4-5-20251001'); assert.equal(modelId('something else'), 'something else');
});
test('a streamed answer is put together exactly', async () => {
  const c = claude(() => sse([{ type: 'message_start', message: {} }, { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hm' } }, { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } }, { type: 'content_block_stop', index: 0 }, { type: 'ping' },
    { type: 'content_block_start', index: 1, content_block: { type: 'web_search_tool_result', tool_use_id: 'a', content: [{ url: 'https://x.gov' }] } }, { type: 'content_block_stop', index: 1 }, { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 't', name: 'findings', input: {} } }, { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"a":"é' } }, { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '’"}' } }, { type: 'content_block_stop', index: 2 }, { type: 'message_delta', delta: { stop_reason: 'tool_use' } }, { type: 'message_stop' }], 5));
  const r = await c.message({ ...ASK, model: 'Opus5.6' }); assert.equal(c.sent[0].model, 'claude-opus-5-6'); assert.equal(c.sent[0].stream, true); assert.deepEqual(r.content, [{ type: 'thinking', thinking: 'hm', signature: 'sig' }, { type: 'web_search_tool_result', tool_use_id: 'a', content: [{ url: 'https://x.gov' }] }, { type: 'tool_use', id: 't', name: 'findings', input: { a: 'é’' } }]); assert.equal(r.stop_reason, 'tool_use');
});
test('cut off, too long, or busy half way: says which', async () => {
  const s = { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }; const bad = async (e, re) => assert.rejects(claude(() => sse(e)).message(ASK), (x) => x.name === 'ClaudeError' && re.test(x.message));
  await bad([s], /cut off/); await bad([s, { type: 'message_delta', delta: { stop_reason: 'max_tokens' } }, { type: 'message_stop' }], /too long/); await bad([{ type: 'error', error: { type: 'overloaded_error', message: 'x' } }], /busy/);
});
test('a wrong model name is explained on the page', async () => {
  const t = await start({ claude: createClaude({ apiKey: 'made-up', fetch: async () => notFound() }) }); try {
    await t.post('/settings/law', WHO.owner, { state: 'OR', auto: 'off' }); await t.post('/policies/new', WHO.admin, { kind: 'policy', title: 'Phones', for: '', text: 'x' }); const u = `/policies/${t.store().forms.papers().list[0].id}/check`; await t.post(u, WHO.admin, { as: 'run' }); let h = ''; for (let i = 0; i < 50; i++) { h = (await t.get(u, WHO.admin)).text; if (!h.includes('data-hr-running')) break; await new Promise((r) => setTimeout(r, 10)); } assert.ok(h.includes('Claude has no model called') && h.includes('Settings → Connections'));
  } finally { await t.close(); }
});
