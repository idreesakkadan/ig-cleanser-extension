const test = require('node:test');
const assert = require('node:assert');
const H = require('../src/core/ui-helpers.js');

const A = [
  { id: '1', username: 'maya.codes', fullName: 'Maya R', isPrivate: false, followsBack: false },
  { id: '2', username: 'trailmix.tom', fullName: 'Tom', isPrivate: true, followsBack: false },
  { id: '3', username: 'amir.designs', fullName: 'Amir', isPrivate: false, followsBack: true },
  { id: '4', username: 'unknown_fb', fullName: '', isPrivate: false, followsBack: null },
];
const ids = r => r.map(a => a.id);

test('filterAccounts: all, not following back, private, selected', () => {
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'all', sel: new Set() })), ['1', '2', '3', '4']);
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'nb', sel: new Set() })), ['1', '2']);
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'pr', sel: new Set() })), ['2']);
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'sel', sel: new Set(['3', '4']) })), ['3', '4']);
});
test('filterAccounts: search matches username or name, case-insensitively, and combines with the filter', () => {
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'all', search: 'TOM', sel: new Set() })), ['2']);
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'all', search: 'maya r', sel: new Set() })), ['1']);
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'nb', search: 'a', sel: new Set() })), ['1', '2']);
  assert.deepStrictEqual(ids(H.filterAccounts(A, { filter: 'all', search: '  ', sel: new Set() })), ['1', '2', '3', '4']);
});
test('estimateMinutes uses the average gap of the chosen pace and never returns less than 1', () => {
  assert.strictEqual(H.estimateMinutes(8, 'careful'), 7);
  assert.strictEqual(H.estimateMinutes(8, 'balanced'), 5);
  assert.strictEqual(H.estimateMinutes(1, 'fast'), 1);
  assert.strictEqual(H.estimateMinutes(0, 'fast'), 0);
  assert.strictEqual(H.estimateMinutes(10, 'nope'), 6); // unknown pace falls back to balanced
});
test('paceSettings maps a pace id to engine settings', () => {
  assert.deepStrictEqual(H.paceSettings('careful', 100), { minDelaySec: 30, maxDelaySec: 70, dailyCap: 100 });
  assert.deepStrictEqual(H.paceSettings('balanced', 60), { minDelaySec: 20, maxDelaySec: 45, dailyCap: 60 });
  assert.deepStrictEqual(H.paceSettings('fast', 150), { minDelaySec: 20, maxDelaySec: 30, dailyCap: 150 });
});
test('plainMessage rewrites known technical errors and passes unknown ones through', () => {
  assert.match(H.plainMessage('Cannot start: not logged in (open instagram.com and log in)'), /not logged in to Instagram/);
  assert.match(H.plainMessage('Stopped at bob: Instagram said OK but you still follow this account (the unfollow request id may be stale: try Learn doc_id)'), /Learn/);
  assert.match(H.plainMessage('Stopped at bob: Instagram kept rate-limiting (3 times). Wait 24-48 hours before running again.'), /24 to 48 hours/);
  assert.match(H.plainMessage('Daily cap (100) reached. Come back tomorrow.'), /today's limit/);
  assert.match(H.plainMessage('Stopped at bob: blocked by Instagram (status 400)'), /blocked/i);
  assert.strictEqual(H.plainMessage('something odd'), 'something odd');
});
test('historyToCsv escapes fields and marks undone entries', () => {
  const csv = H.historyToCsv([{ username: 'a', ts: Date.UTC(2026, 11, 10, 9, 0, 0), undone: false }, { username: 'we,ird"x', ts: Date.UTC(2026, 11, 10, 10, 0, 0), undone: true }]);
  assert.strictEqual(csv, 'username,time,status\na,2026-12-10T09:00:00.000Z,unfollowed\n"we,ird""x",2026-12-10T10:00:00.000Z,followed again\n');
});
test('formatEta words', () => {
  assert.strictEqual(H.formatEta(0), 'less than a minute');
  assert.strictEqual(H.formatEta(40), 'about 1 min');
  assert.strictEqual(H.formatEta(3000), 'about 50 min');
  assert.strictEqual(H.formatEta(7500), 'about 2 h 5 min');
});
