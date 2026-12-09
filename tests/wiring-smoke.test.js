const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('MAIN-world scripts load in manifest order in a page-like context and answer a command', async () => {
  const handlers = []; const events = [];
  const ctx = {
    document: { cookie: '', documentElement: { innerHTML: '' } },
    fetch: async () => ({ ok: false, status: 500, text: async () => '' }),
    setTimeout, console, URLSearchParams, JSON, Promise, Date, Math,
    addEventListener: (t, h) => { if (t === 'message') handlers.push(h); },
  };
  ctx.window = ctx;
  let win;
  ctx.postMessage = data => { if (data && data.source === 'igc-evt') events.push(data.evt); for (const h of handlers) h({ source: win, data }); };
  vm.createContext(ctx);
  win = vm.runInContext('window', ctx);
  for (const f of manifest.content_scripts.find(c => c.world === 'MAIN').js) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  assert.ok(events.some(e => e.type === 'ready'));
  ctx.postMessage({ source: 'igc-cmd', cmd: { cmd: 'dryRun', list: { usernames: ['a'], ids: [] } } });
  await new Promise(r => setTimeout(r, 50));
  assert.ok(events.some(e => e.type === 'log' && /not logged in/i.test(e.msg)), 'expected a not-logged-in log from the engine; got ' + JSON.stringify(events));
  assert.strictEqual(events.filter(e => e.type === 'state').pop().status, 'error');
});
