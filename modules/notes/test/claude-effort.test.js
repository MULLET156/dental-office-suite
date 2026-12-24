'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createClaude } = require('../lib/claude');

// Made-up answers only. A model that refuses output_config.effort gets one more try without it.
test('a model that refuses the effort setting is asked again without it', async () => {
  const bodies = [];
  const fetch = async (url, o) => {
    const b = JSON.parse(o.body); bodies.push(b);
    if (b.output_config) return new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'output_config.effort: not supported by this model' } }), { status: 400 });
    return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 });
  };
  const c = createClaude({ apiKey: 'test', fetch });
  const r = await c.message({ model: 'claude-haiku-x', system: 's', messages: [{ role: 'user', content: 'hi' }], effort: 'medium' });
  assert.equal(r.content[0].text, 'ok');
  assert.equal(bodies.length, 2);
  assert.ok(bodies[0].output_config && !bodies[1].output_config);
});

test('other errors are not retried', async () => {
  let n = 0;
  const fetch = async () => { n++; return new Response(JSON.stringify({ error: { type: 'invalid_request_error', message: 'messages: bad' } }), { status: 400 }); };
  const c = createClaude({ apiKey: 'test', fetch });
  await assert.rejects(c.message({ model: 'm', system: 's', messages: [], effort: 'medium' }));
  assert.equal(n, 1);
});
