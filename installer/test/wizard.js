#!/usr/bin/env node
'use strict';
// Goes through the Dashboard's setup wizard like a person would, on the DEMO Open Dental
// only, then checks the suite works end to end:
//   setup code -> owner -> practice -> "Try it with the demo database" -> modules on
//   -> the gateway reports "demo" -> each module got its keys and opens through the Dashboard.
// Invented owner, invented practice, the throwaway CI setup code.
//
//   node test/wizard.js        (after test/smoke.js has passed)
const { DASH, req, post, checkSuiteWorks, anyFailed, fail, CI } = require('./http');

(async () => {
  await req(`${DASH}/setup`);
  await post('/setup', { code: CI.code, name: CI.owner.name, username: CI.owner.username, password: CI.owner.password, password2: CI.owner.password }, 'setup code + owner account');
  await post('/settings/wizard/practice', { practiceName: CI.practice, tz: 'America/Los_Angeles', days: 'mon,tue,wed,thu' }, 'wizard: practice');
  await post('/settings/wizard/opendental', { mode: 'demo', password: CI.owner.password }, 'wizard: Try it with the demo database');
  await post('/settings/wizard/modules', { on: CI.modules.join(',') }, 'wizard: modules on');
  await checkSuiteWorks(CI.modules);
  process.exit(anyFailed() ? 1 : 0);
})().catch((e) => { fail('wizard', e.message); process.exit(1); });
