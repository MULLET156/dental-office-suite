'use strict';
// No minimum password length (Ryan, 2026-12-16): any non-empty password is accepted.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Users, MIN_PASSWORD } = require('../lib/users');

test('a short password is accepted; an empty one is not', async () => {
  assert.equal(MIN_PASSWORD, 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdc-pw-'));
  const users = new Users(path.join(dir, 'users.json'));
  await users.create({ username: 'fakeshort', password: 'abc', roles: ['owner'], name: 'Fake Short' });
  await assert.rejects(() => users.create({ username: 'fakeempty', password: '', roles: ['owner'], name: 'Fake Empty' }));
});
