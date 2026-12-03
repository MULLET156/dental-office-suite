#!/usr/bin/env node
'use strict';
// The settings backup round trip (BACKUP.md), on the demo Open Dental only:
//
//   node test/backup.js make    <file>   after test/wizard.js: Settings -> Backup -> Make backup
//   node test/backup.js restore <file>   on a fresh install: first screen -> Restore from a backup
//
// "make" also checks that the outside of the file shows nothing private. "restore" checks
// the owner can log in again and the whole suite works again, with fresh module keys.
const fs = require('node:fs');
const { DASH, req, json, ok, fail, anyFailed, post, checkSuiteWorks, CI } = require('./http');

async function login(label) {
  const r = await req(`${DASH}/login`, { form: { username: CI.owner.username, password: CI.owner.password } });
  if (r.status === 302 || r.status === 303) ok(`${label}owner logs in`); else fail(`${label}owner logs in`, `HTTP ${r.status}`);
}

async function make(file) {
  await login('');
  // An AI key in Settings → Connections (CONTRACT §8, #273), marked OK for patient information,
  // so the backup has to carry it and the restore has to give it out again. The workflow checks
  // which modules got it (only the ones that use AI).
  await post('/settings/connections/key-openai', { password: CI.owner.password, key: CI.fakeAiKey }, 'save an AI key in Settings → Connections');
  await post('/settings/connections/baa-openai', { password: CI.owner.password, baa: 'yes' }, 'mark it OK for patient information');
  const r = await req(`${DASH}/settings/backup/make`, { form: { password: CI.owner.password, passphrase: CI.passphrase, passphrase2: CI.passphrase } });
  if (r.status !== 200 || !/attachment/i.test(r.headers['content-disposition'] || '')) return fail('make a settings backup', `HTTP ${r.status} ${r.location}`);
  ok('make a settings backup');
  fs.writeFileSync(file, r.raw);
  const f = json(r.text);
  const ids = (f.parts || []).map((p) => p.id).sort().join(',');
  if (f.format === 'tdc-office-backup' && ids === 'dashboard,gateway,modules') ok('backup has the dashboard, modules and gateway parts');
  else fail('backup has the dashboard, modules and gateway parts', `format ${f.format}, parts ${ids}`);
  if (f.opendental === 'demo') ok('backup records it was made on the demo'); else fail('backup records it was made on the demo', `opendental: ${f.opendental}`);
  const leaks = [CI.practice, CI.owner.username, CI.owner.name, CI.passphrase, CI.code].filter((s) => r.text.includes(s));
  if (leaks.length === 0) ok('nothing private on the outside of the file'); else fail('nothing private on the outside of the file', `${leaks.length} found`);
}

async function restore(file) {
  await req(`${DASH}/setup`);
  const r = await req(`${DASH}/setup/restore`, { multipart: { code: CI.code, backup: { filename: 'ci.tdcbak', data: fs.readFileSync(file) }, passphrase: CI.passphrase } });
  const page = r.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  if (r.status === 200 && /restored/i.test(page)) ok('restore from the backup on the first screen');
  else fail('restore from the backup on the first screen', `HTTP ${r.status}: ${page.slice(0, 160)}`);
  await login('after restore: ');
  await checkSuiteWorks(CI.modules, 'after restore: ');
}

(async () => {
  const [mode, file] = process.argv.slice(2);
  if (!file || !['make', 'restore'].includes(mode)) { console.log('usage: node test/backup.js make|restore <file>'); process.exit(2); }
  await (mode === 'make' ? make(file) : restore(file));
  process.exit(anyFailed() ? 1 : 0);
})().catch((e) => { fail('backup', e.message); process.exit(1); });
