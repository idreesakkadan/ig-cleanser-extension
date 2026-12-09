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

const tick = () => new Promise(r => setImmediate(r));

test('captures from a FormData body', async () => {
  const win = fakeWin(); const got = [];
  installLearner(win, id => got.push(id));
  const fd = new FormData(); for (const [k, v] of body) fd.append(k, v);
  await win.fetch('/api/graphql', { method: 'POST', body: fd });
  assert.deepStrictEqual(got, ['555']);
});
test('captures from a Request-like input with the body inside', async () => {
  const win = fakeWin(); const got = [];
  installLearner(win, id => got.push(id));
  await win.fetch({ url: 'https://www.instagram.com/api/graphql', clone() { return { text: async () => body.toString() }; } });
  await tick();
  assert.deepStrictEqual(got, ['555']);
});
test('captures from XMLHttpRequest and restores it on uninstall', () => {
  const sent = [];
  function XHR() {}
  XHR.prototype.open = function (m, u) { this.u = u; };
  XHR.prototype.send = function (b) { sent.push(b); };
  const win = { fetch: async () => 'r', XMLHttpRequest: XHR };
  const origOpen = XHR.prototype.open, origSend = XHR.prototype.send; const got = [];
  const off = installLearner(win, id => got.push(id));
  const x = new XHR(); x.open('POST', '/api/graphql'); x.send(body.toString());
  assert.deepStrictEqual(got, ['555']);
  assert.strictEqual(sent.length, 1);
  off();
  assert.strictEqual(XHR.prototype.open, origOpen); assert.strictEqual(XHR.prototype.send, origSend);
});
