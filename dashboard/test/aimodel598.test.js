'use strict';
// #598: Claude model as option buttons; only a model the key can use, tried once. Fake keys and a fake Anthropic only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, OWNER } = require('./helpers');
const AIM = require('../lib/aimodels');

const KEY = 'sk-ant-fake-598-not-a-real-key';
function anthropic(ids, { failModel = '' } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push(url);
    const json = (status, body) => ({ status, json: async () => body });
    if (url.includes('/models')) return json(200, { data: ids.map((id) => ({ id })) });
    const { model } = JSON.parse(init.body);
    if (model === failModel) return json(404, { error: { message: `model: ${model}` } });
    return json(200, { content: [{ text: 'OK' }] });
  };
  return { fetchImpl, calls };
}

test('normalize: hand-typed names become the API name', () => {
  for (const s of ['Opus5.6', 'opus 5.6', 'Claude Opus 5.6', 'claude-opus-5.6', 'claude-opus-5-6']) assert.equal(AIM.normalize(s), 'claude-opus-5-6', s);
  assert.equal(AIM.normalize('  '), '');
  assert.equal(AIM.normalize('claude-sonnet-5-5'), 'claude-sonnet-5-5');
  assert.equal(AIM.nameOf('claude-sonnet-5-5'), 'Sonnet 5.5');
});

test('buttons follow the key; a model the key can\'t use is refused; a saved bad name warns on Connections and Status', async (t) => {
  const fake = anthropic(['claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-sonnet-5-5'], { failModel: 'claude-haiku-5-5' });
  const ctx = await startAll({ hello: false, shared: true, appOptions: { claudeFetch: fake.fetchImpl } });
  t.after(() => ctx.close());
  const cookie = await setupOwner(ctx);
  await ctx.post('/settings/connections/key-claude', { key: KEY, password: OWNER.password }, { cookie });
  const env = () => { try { return fs.readFileSync(path.join(ctx.modulesDir, 'planner', 'module.env'), 'utf8'); } catch { return ''; } };

  let page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /class="tdc-choices"/);
  assert.match(page, /name="model" value="" checked/, 'Automatic by default');
  assert.match(page, /value="claude-sonnet-5-6"/);
  assert.doesNotMatch(page, /value="claude-opus-5-6"/, 'this key has no Opus');
  assert.ok(!page.includes(KEY));

  // Not on the key's list: refused, nothing saved.
  let r = await ctx.post('/settings/connections/ai-model', { model: 'Opus5.6' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), '');
  // On the list but Claude doesn't answer with it: refused.
  await ctx.post('/settings/connections/ai-model', { model: 'claude-haiku-5-5' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), '');
  // Good: saved, tried once, handed out.
  await ctx.post('/settings/connections/ai-model', { model: 'claude-sonnet-5-6' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), 'claude-sonnet-5-6');
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /name="model" value="claude-sonnet-5-6" checked/);
  assert.doesNotMatch(page, /role="alert"><a href="#claude-model"/);

  // An old bad saved name (as in the office on 2026-12-23): read as the API name, and warned about while the key can't use it.
  ctx.app.config.data.aiModel = 'Opus5.6'; ctx.app.config.save();
  assert.equal(ctx.app.config.aiModel(), 'claude-opus-5-6');
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /href="#claude-model">This key can(&#39;|')t use the Claude model/);
  assert.match(page, /name="model" value="claude-opus-5-6" checked/, 'the saved one stays visible');
  assert.match((await ctx.req('GET', '/settings/status', { cookie })).text, /Fix it in Connections/);
  r = await ctx.post('/settings/connections/ai-model', { model: '' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), '');
  assert.doesNotMatch(env(), /TDC_AI_MODEL/);
});
