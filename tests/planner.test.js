const test = require('node:test');
const assert = require('node:assert');
const { matchTargets, nextDelayMs, localDayKey, bumpCounter, remainingToday } = require('../src/core/planner.js');

const following = [{ id: '1', username: 'Alice' }, { id: '2', username: 'bob' }];

test('matches by id or case-insensitive username', () => {
  const r = matchTargets(following, { usernames: ['alice'], ids: ['2'] });
  assert.deepStrictEqual(r.matched.map(m => m.id).sort(), ['1', '2']);
  assert.deepStrictEqual(r.notFollowing, []);
});
test('username changed but id listed still matches', () => {
  const r = matchTargets(following, { usernames: ['old_name'], ids: ['1'] });
  assert.deepStrictEqual(r.matched.map(m => m.id), ['1']);
  assert.deepStrictEqual(r.notFollowing, ['old_name']);
});
test('notFollowing lists entries with no match', () => {
  const r = matchTargets(following, { usernames: ['zed'], ids: ['99999'] });
  assert.deepStrictEqual(r.notFollowing.sort(), ['99999', 'zed']);
  assert.deepStrictEqual(r.matched, []);
});
test('nextDelayMs stays within bounds', () => {
  assert.strictEqual(nextDelayMs(() => 0, 30000, 70000), 30000);
  assert.ok(nextDelayMs(() => 0.999999, 30000, 70000) <= 70000);
});
test('localDayKey is YYYY-MM-DD in local time', () => {
  assert.strictEqual(localDayKey(new Date(2026, 11, 10, 23, 59)), '2026-12-10');
});
test('remainingToday resets on a new local day', () => {
  const now = new Date(2026, 11, 10, 9, 0);
  assert.strictEqual(remainingToday({ day: '2026-12-09', count: 100 }, 100, now), 100);
  assert.strictEqual(remainingToday({ day: '2026-12-10', count: 40 }, 100, now), 60);
  assert.strictEqual(remainingToday(null, 100, now), 100);
});
test('bumpCounter increments same day and restarts on a new day', () => {
  const now = new Date(2026, 11, 10, 9, 0);
  assert.deepStrictEqual(bumpCounter({ day: '2026-12-10', count: 3 }, now), { day: '2026-12-10', count: 4 });
  assert.deepStrictEqual(bumpCounter({ day: '2026-12-09', count: 99 }, now), { day: '2026-12-10', count: 1 });
  assert.deepStrictEqual(bumpCounter(null, now), { day: '2026-12-10', count: 1 });
});
