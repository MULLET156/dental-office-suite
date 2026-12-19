'use strict';
// #513: the busy script must not drop the pressed button (action=confirm) from the form data.
// Runs public/insurance.js against a tiny stand-in DOM that builds the form data the way a browser
// does: after the submit event, leaving out a disabled submitter.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'insurance.js'), 'utf8');

function setup() {
  const button = (value) => ({ name: 'action', value, textContent: value, disabled: false, type: 'submit' });
  const buttons = [button('confirm'), button('save'), button('discard')];
  const listeners = [];
  const attrs = {};
  const form = {
    dataset: { busyText: 'Saving…' },
    addEventListener: (t, fn) => { if (t === 'submit') listeners.push(fn); },
    querySelector: (s) => (s === 'button[type=submit]' ? buttons[0] : null),
    setAttribute: (k, v) => { attrs[k] = v; },
    getAttribute: (k) => attrs[k] ?? null,
  };
  const timers = [];
  const document = {
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: (s) => (s === 'form[data-busy-text]' ? [form] : []),
  };
  vm.runInNewContext(SRC, { document, window: {}, setTimeout: (fn) => timers.push(fn), fetch: () => Promise.reject(new Error('no')), console });
  // Press a button: run the submit listeners, then build the form data as a browser does.
  function press(b) {
    let prevented = false;
    const e = { submitter: b, preventDefault: () => { prevented = true; } };
    listeners.forEach((fn) => fn(e));
    const data = prevented ? null : (b.disabled ? {} : { [b.name]: b.value });
    timers.splice(0).forEach((fn) => fn());
    return data;
  }
  return { buttons, press };
}

test('busy script: Confirm reaches the server as action=confirm (#513)', () => {
  const { buttons, press } = setup();
  assert.deepEqual(press(buttons[0]), { action: 'confirm' });
  assert.equal(buttons[0].disabled, true); // disabled afterwards
  assert.equal(press(buttons[0]), null); // a second press is stopped
});

test('busy script: Discard sends action=discard, not Confirm', () => {
  const { buttons, press } = setup();
  assert.deepEqual(press(buttons[2]), { action: 'discard' });
  assert.equal(buttons[0].disabled, false); // Confirm untouched
});
