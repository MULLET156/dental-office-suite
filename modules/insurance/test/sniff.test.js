'use strict';
// File names lie (Flex saves JPEG photos named .png in Imaging, 2026-12-24): the type comes from the bytes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { sniffType, contentBlock } = require('../lib/drafting');

const b64 = (...bytes) => Buffer.from([...bytes, ...Array(20).fill(0)]).toString('base64');

test('sniffType reads the first bytes', () => {
  assert.equal(sniffType(b64(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg');
  assert.equal(sniffType(b64(0x89, 0x50, 0x4e, 0x47)), 'image/png');
  assert.equal(sniffType(b64(0x25, 0x50, 0x44, 0x46)), 'application/pdf');
  assert.equal(sniffType(b64(1, 2, 3, 4)), null);
});

test('a JPEG labelled image/png goes to Claude as image/jpeg', () => {
  const block = contentBlock({ mediaType: 'image/png', base64: b64(0xff, 0xd8, 0xff, 0xe0) });
  assert.equal(block.source.media_type, 'image/jpeg');
});
