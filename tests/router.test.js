const test = require('node:test');
const assert = require('node:assert');
const { handleCommand } = require('../src/page/router.js');

function ctx() {
  const calls = [];
  const rec = name => (...a) => { calls.push([name, ...a]); return Promise.resolve(); };
  return { calls, engine: { dryRun: rec('dryRun'), start: rec('start'), pause: rec('pause'), resume: rec('resume'), stop: rec('stop'), hydrate: rec('hydrate'), emitState: rec('emitState'), loadAccounts: rec('loadAccounts'), refollow: rec('refollow') }, learner: { on: rec('on'), off: rec('off') } };
}
const list = { usernames: ['a'], ids: [] };

test('dryRun calls engine.dryRun with the list', async () => {
  const c = ctx(); await handleCommand(c, { cmd: 'dryRun', list });
  assert.deepStrictEqual(c.calls, [['dryRun', list]]);
});
test('start passes list and settings', async () => {
  const c = ctx(); const settings = { minDelaySec: 30, maxDelaySec: 70, dailyCap: 100 };
  await handleCommand(c, { cmd: 'start', list, settings });
  assert.deepStrictEqual(c.calls, [['start', list, settings]]);
});
test('pause, resume and stop map one to one', async () => {
  const c = ctx();
  for (const cmd of ['pause', 'resume', 'stop']) await handleCommand(c, { cmd });
  assert.deepStrictEqual(c.calls.map(x => x[0]), ['pause', 'resume', 'stop']);
});
test('hydrate passes state', async () => {
  const c = ctx(); const state = { done: ['1'] };
  await handleCommand(c, { cmd: 'hydrate', state });
  assert.deepStrictEqual(c.calls, [['hydrate', state]]);
});
test('learnOn and learnOff toggle the learner', async () => {
  const c = ctx();
  await handleCommand(c, { cmd: 'learnOn' }); await handleCommand(c, { cmd: 'learnOff' });
  assert.deepStrictEqual(c.calls.map(x => x[0]), ['on', 'off']);
});
test('unknown cmd is ignored without throwing', async () => {
  const c = ctx(); await handleCommand(c, { cmd: 'nope' }); await handleCommand(c, null);
  assert.deepStrictEqual(c.calls, []);
});

test('getState asks the engine to re-emit its status', async () => {
  const c = ctx(); await handleCommand(c, { cmd: 'getState' });
  assert.deepStrictEqual(c.calls, [['emitState']]);
});

test('loadAccounts and refollow map to the engine', async () => {
  const c = ctx(); const target = { id: '1', username: 'a' };
  await handleCommand(c, { cmd: 'loadAccounts' }); await handleCommand(c, { cmd: 'refollow', target });
  assert.deepStrictEqual(c.calls, [['loadAccounts'], ['refollow', target]]);
});
