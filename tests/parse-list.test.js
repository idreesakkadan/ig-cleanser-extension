const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseList } = require('../src/core/parse-list.js');

test('strips BOM, CRLF, quotes, @ and URLs', () => {
  const r = parseList('﻿"@Foo_Bar"\r\nhttps://www.instagram.com/baz.q/\r\n');
  assert.deepStrictEqual(r.usernames, ['foo_bar', 'baz.q']);
});
test('dedupes and lowercases', () => {
  const r = parseList('Abc\nabc\nABC\n');
  assert.deepStrictEqual(r.usernames, ['abc']);
});
test('uses the "username" column when a header exists', () => {
  const r = parseList('row,username,followers\n8,abc,1\n9,def,2\n');
  assert.deepStrictEqual(r.usernames, ['abc', 'def']);
});
test('uses first column when no header', () => {
  const r = parseList('abc,1\ndef,2\n');
  assert.deepStrictEqual(r.usernames, ['abc', 'def']);
});
test('all-digit tokens of 5+ digits go to ids', () => {
  const r = parseList('8609897695\nabc\n');
  assert.deepStrictEqual(r.ids, ['8609897695']);
  assert.deepStrictEqual(r.usernames, ['abc']);
});
test('bad tokens go to invalid', () => {
  const r = parseList('has space\n' + 'x'.repeat(31) + '\nok_name\n');
  assert.deepStrictEqual(r.usernames, ['ok_name']);
  assert.strictEqual(r.invalid.length, 2);
});
test('parses the real dry-run file', () => {
  const text = fs.readFileSync(path.join(__dirname, '../../ig-data/unfollow_dry_run.csv'), 'utf8');
  const r = parseList(text);
  assert.strictEqual(r.usernames.length, 233);
  assert.strictEqual(r.invalid.length, 0);
  assert.ok(r.usernames.includes('__deleted__bhiebeaajafabaaac'));
});
