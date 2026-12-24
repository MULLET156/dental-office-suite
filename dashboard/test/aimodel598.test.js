'use strict';
// #598 + Ryan 2026-12-24: Claude model as buttons, one per family, each following Anthropic's newest model the
// key can use. Fake keys and a fake Anthropic only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startAll, setupOwner, login, OWNER } = require('./helpers');
const AIM = require('../lib/aimodels');

const KEY = 'sk-ant-fake-598-not-a-real-key';
function anthropic(models, { failModel = '' } = {}) {
  const state = { models };
  const fetchImpl = async (url, init = {}) => {
    const json = (status, body) => ({ status, json: async () => body });
    if (url.includes('/models')) return json(200, { data: state.models.map(([id, created_at]) => ({ id, created_at })) });
    const { model } = JSON.parse(init.body);
    return model === failModel ? json(404, { error: { message: `model: ${model}` } }) : json(200, { content: [{ text: 'OK' }] });
  };
  return { fetchImpl, state };
}

test('names: any spelling becomes a family; newest picks the latest plain ID', () => {
  for (const s of ['Opus5.6', 'opus', 'Claude Opus 5.6', 'claude-opus-5-6']) assert.equal(AIM.normalize(s), 'opus', s);
  assert.equal(AIM.normalize('gpt'), '');
  assert.equal(AIM.nameOf('claude-sonnet-5-6'), 'Sonnet 5.6');
  assert.equal(AIM.newest('opus', ['claude-opus-6', 'claude-opus-5-6', 'claude-sonnet-5-6']), 'claude-opus-6');
  assert.equal(AIM.newest('opus', ['claude-opus-5-6-20261201', 'claude-opus-5-6']), 'claude-opus-5-6');
});

test('each button follows its newest model; a family the key lacks is refused; a new release moves every module', async (t) => {
  const fake = anthropic([['claude-sonnet-5-6', '2026-11-01'], ['claude-haiku-5-5', '2026-08-01'], ['claude-sonnet-5-5', '2026-06-01']], { failModel: 'claude-haiku-5-5' });
  const ctx = await startAll({ hello: false, shared: true, appOptions: { claudeFetch: fake.fetchImpl } });
  t.after(() => ctx.close());
  let cookie = await setupOwner(ctx);
  await ctx.post('/settings/connections/key-claude', { key: KEY, password: OWNER.password }, { cookie });
  await ctx.post('/settings/modules/add', { id: 'planner' }, { cookie });
  const env = () => { try { return fs.readFileSync(path.join(ctx.modulesDir, 'planner', 'module.env'), 'utf8'); } catch { return ''; } };

  let page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /name="model" value="sonnet" checked/, 'Sonnet by default');
  assert.match(page, /Now Sonnet 5\.6; moves to the newest by itself/);
  assert.doesNotMatch(page, /value="opus"/, 'this key has no Opus');
  assert.ok(!page.includes(KEY));

  await ctx.post('/settings/connections/ai-model', { model: 'opus' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), 'sonnet', 'no Opus on this key: refused');
  await ctx.post('/settings/connections/ai-model', { model: 'haiku' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), 'sonnet', 'Claude did not answer: refused');

  // Anthropic releases Opus 5.6 and later Opus 6: the office picks Opus once and follows it.
  fake.state.models = [['claude-opus-5-6', '2026-12-01'], ...fake.state.models];
  ctx.clock.t += 31 * 60000; cookie = (await login(ctx, OWNER.username, OWNER.password)).cookie;
  await ctx.post('/settings/connections/ai-model', { model: 'opus' }, { cookie });
  assert.equal(ctx.app.config.aiModel(), 'opus');
  assert.match(env(), /^TDC_AI_MODEL=claude-opus-5-6$/m);
  fake.state.models = [['claude-opus-6', '2027-03-01'], ...fake.state.models];
  ctx.clock.t += 31 * 60000; cookie = (await login(ctx, OWNER.username, OWNER.password)).cookie;
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /name="model" value="opus" checked/);
  assert.match(page, /Now Opus 6;/);
  assert.match(env(), /^TDC_AI_MODEL=claude-opus-6$/m, 'every module moved to the new Opus');

  // An old saved ID reads as its family; a family the key loses warns on Connections and Status.
  ctx.app.config.data.aiModel = 'Haiku4.5'; ctx.app.config.save();
  assert.equal(ctx.app.config.aiModel(), 'haiku');
  fake.state.models = fake.state.models.filter(([id]) => !id.includes('haiku'));
  ctx.clock.t += 31 * 60000; cookie = (await login(ctx, OWNER.username, OWNER.password)).cookie;
  page = (await ctx.req('GET', '/settings/connections', { cookie })).text;
  assert.match(page, /href="#claude-model">The Anthropic key can(&#39;|')t use any Haiku model/);
  assert.match((await ctx.req('GET', '/settings/status', { cookie })).text, /Fix it in Connections/);
});
