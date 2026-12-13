'use strict';
// To do ticks are saved to the module's own folder so a restart keeps them (Ryan, 2026-12-12).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTicks } = require('../lib/todo');

test('ticks survive a restart, drop past days, and hold no patient details', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-ticks-'));
  try {
    const file = path.join(dir, 'data', 'todo-ticks.json');
    const a = createTicks({ file });
    a.set('2026-11-16', 'verify:9002', true, 'Jo Tester', '2026-11-16');
    a.set('2026-11-16', 'xray:9003:FMX', true, 'Jo Tester', '2026-11-16');
    a.set('2026-11-16', 'xray:9003:FMX', false, 'Jo Tester', '2026-11-16');
    const b = createTicks({ file }); // a restart
    assert.deepStrictEqual([...b.get('2026-11-16').keys()], ['verify:9002']);
    assert.strictEqual(b.get('2026-11-16').get('verify:9002').by, 'Jo Tester');
    const saved = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(saved, /Sampleton|Testerson|PatNum|LName/, 'ids and who ticked only');
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
    b.set('2026-11-17', 'confirm:9010', true, 'Jo Tester', '2026-11-17'); // next day: yesterday's go
    const c = createTicks({ file });
    assert.strictEqual(c.get('2026-11-16').size, 0);
    assert.strictEqual(c.get('2026-11-17').size, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an unwritable or broken file keeps working in memory and logs once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-ticks-'));
  try {
    const file = path.join(dir, 'todo-ticks.json');
    fs.writeFileSync(file, '{not json');
    const logs = [];
    const t = createTicks({ file: path.join(file, 'x.json'), log: (o) => logs.push(o.event) }); // parent is a file: can't write
    t.set('2026-11-16', 'confirm:1', true, 'Jo', '2026-11-16');
    t.set('2026-11-16', 'confirm:2', true, 'Jo', '2026-11-16');
    assert.strictEqual(t.get('2026-11-16').size, 2);
    assert.deepStrictEqual(logs, ['todo_ticks_not_saved']);
    const broken = [];
    createTicks({ file, log: (o) => broken.push(o.event) });
    assert.deepStrictEqual(broken, ['todo_ticks_unreadable']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
