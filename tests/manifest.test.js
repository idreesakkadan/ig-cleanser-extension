const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const exists = p => fs.existsSync(path.join(root, p));

test('every file referenced by the manifest exists', () => {
  const files = [manifest.background.service_worker, manifest.side_panel.default_path];
  for (const cs of manifest.content_scripts) files.push(...cs.js);
  for (const f of files) assert.ok(exists(f), 'missing ' + f);
});
test('MAIN-world scripts load core before engine, engine before main', () => {
  const js = manifest.content_scripts.find(c => c.world === 'MAIN').js;
  const i = n => js.findIndex(f => f.endsWith(n));
  assert.ok(i('protocol.js') < i('engine.js') && i('planner.js') < i('engine.js'));
  assert.ok(i('router.js') < i('main.js') && i('learner.js') < i('main.js') && i('engine.js') < i('main.js'));
});
test('scripts and styles referenced by panel.html exist', () => {
  const html = fs.readFileSync(path.join(root, 'sidepanel/panel.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(root, 'sidepanel', m[1])), 'missing ' + m[1]);
});
test('host access is limited to instagram.com', () => {
  assert.deepStrictEqual(manifest.host_permissions, ['https://www.instagram.com/*']);
  assert.deepStrictEqual([...manifest.permissions].sort(), ['sidePanel', 'storage']);
});
