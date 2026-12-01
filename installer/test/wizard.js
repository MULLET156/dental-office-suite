#!/usr/bin/env node
'use strict';
// Goes through the Dashboard's setup wizard like a person would, on the DEMO Open Dental
// only, then checks the suite works end to end:
//   setup code -> owner -> practice -> "Try it with the demo database" -> modules on
//   -> the gateway reports "demo" -> each module got its keys and opens through the Dashboard.
// Invented owner, invented practice, the throwaway CI setup code.
//
//   node test/wizard.js        (after test/smoke.js has passed)
const { DASH, req, post, checkSuiteWorks, anyFailed, ok, fail, CI } = require('./http');

(async () => {
  await req(`${DASH}/setup`);
  await post('/setup', { code: CI.code, name: CI.owner.name, username: CI.owner.username, password: CI.owner.password, password2: CI.owner.password }, 'setup code + owner account');
  // Exactly what the real form sends: one "days" value per ticked box, 0 = Sunday … 6 = Saturday.
  await post('/settings/wizard/practice', [['practiceName', CI.practice], ['tz', 'America/Los_Angeles'], ['days', '1'], ['days', '2'], ['days', '3'], ['days', '4'], ['closed', '']], 'wizard: practice (Mon–Thu)');
  await post('/settings/wizard/opendental', { mode: 'demo', password: CI.owner.password }, 'wizard: Try it with the demo database');
  await post('/settings/wizard/modules', { on: CI.modules.join(',') }, 'wizard: modules on');
  // The home page's "Finish setting up" note lists the steps still to do. After these three,
  // only Staff and HTTPS (skippable) may be left: a step the Dashboard quietly ignored would show.
  const home = (await req(`${DASH}/`)).text;
  const left = (home.match(/Finish setting up[\s\S]*?\(([^)]*)\)/) || [])[1] || '';
  const notDone = ['Practice', 'Open Dental', 'Modules'].filter((s) => left.includes(s));
  if (notDone.length === 0) ok(`wizard steps really done (left: ${left || 'none'})`); else fail('wizard steps really done', `still listed: ${notDone.join(', ')}`);
  await checkSuiteWorks(CI.modules);
  process.exit(anyFailed() ? 1 : 0);
})().catch((e) => { fail('wizard', e.message); process.exit(1); });
