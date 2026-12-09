const test = require('node:test');
const assert = require('node:assert');
const { installLearner } = require('../src/page/learner.js');
const { buildUnfollowBody } = require('../src/core/protocol.js');

const body = buildUnfollowBody({ me: '1', dtsg: 'a', lsd: 'l', id: '2', docId: '555' });
function fakeWin() { const calls = []; return { calls, fetch: async (u, i) => { calls.push([u, i]); return 'resp'; } }; }

test('captures doc_id from a string body and still calls the original fetch', async () => {
  const win = fakeWin(); const got = [];
  installLearner(win, id => got.push(id));
  const r = await win.fetch('/api/graphql', { method: 'POST', body: body.toString() });
  assert.deepStrictEqual(got, ['555']);
  assert.strictEqual(r, 'resp');
  assert.strictEqual(win.calls.length, 1);
});
test('captures from a URLSearchParams body', async () => {
  const win = fakeWin(); const got = [];
  installLearner(win, id => got.push(id));
  await win.fetch('https://www.instagram.com/api/graphql', { method: 'POST', body });
  assert.deepStrictEqual(got, ['555']);
});
test('ignores other friendly names and other URLs', async () => {
  const win = fakeWin(); const got = [];
  installLearner(win, id => got.push(id));
  await win.fetch('/api/graphql', { method: 'POST', body: 'fb_api_req_friendly_name=other&doc_id=1' });
  await win.fetch('/something/else', { method: 'POST', body: body.toString() });
  assert.deepStrictEqual(got, []);
});
test('uninstall restores the original fetch', async () => {
  const win = fakeWin(); const orig = win.fetch; const got = [];
  const off = installLearner(win, id => got.push(id));
  assert.notStrictEqual(win.fetch, orig);
  off();
  assert.strictEqual(win.fetch, orig);
});
