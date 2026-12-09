const test = require('node:test');
const assert = require('node:assert');
const { createEngine } = require('../src/page/engine.js');

const S = { minDelaySec: 30, maxDelaySec: 70, dailyCap: 100 };
const users = n => Array.from({ length: n }, (_, i) => ({ id: String(i + 1), username: 'u' + (i + 1) }));

function makeEnv(o = {}) {
  const followed = new Map((o.following || users(3)).map(f => [f.id, f]));
  const events = [], sleeps = [], calls = [];
  const cookies = o.cookies || { ds_user_id: '999', csrftoken: 'csrf' };
  const pageSize = o.pageSize || 200;
  let pageReq = 0, gqlReq = 0;
  const res = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => body });
  const env = {
    events, sleeps, calls, followed,
    gql: () => calls.filter(c => c.url.includes('/api/graphql')),
    fetch: async (url, opts = {}) => {
      calls.push({ url, opts });
      const u = new URL(url, 'https://www.instagram.com');
      if (u.pathname === '/') return res(200, '<html>"DTSGInitialData",[],{"token":"dtsg"} "LSD",[],{"token":"lsd"}</html>');
      if (u.pathname.endsWith('/following/') && u.searchParams.has('query')) {
        const q = u.searchParams.get('query').toLowerCase();
        return res(200, JSON.stringify({ users: [...followed.values()].filter(f => f.username.toLowerCase() === q) }));
      }
      if (u.pathname.endsWith('/following/')) {
        pageReq++;
        if (o.failPage && pageReq === o.failPage) return res(500, 'boom');
        const all = [...followed.values()]; const start = Number(u.searchParams.get('max_id') || 0);
        const slice = all.slice(start, start + pageSize);
        const body = { users: slice };
        if (start + pageSize < all.length) body.next_max_id = String(start + pageSize);
        return res(200, JSON.stringify(body));
      }
      if (u.pathname === '/api/graphql') {
        const mode = typeof o.graphql === 'function' ? o.graphql(gqlReq) : (o.graphql || 'ok'); gqlReq++;
        const id = JSON.parse(new URLSearchParams(opts.body).get('variables')).target_user_id;
        if (mode === 'blocked') return res(429, '{}');
        if (mode === 'html') return res(200, '<!DOCTYPE html><html></html>');
        if (mode === 'ok') followed.delete(id);
        return res(200, '{"data":{"ok":true}}');
      }
      return res(404, '');
    },
    deps: null,
  };
  env.hooks = {};
  env.deps = {
    fetch: env.fetch,
    getCookie: n => cookies[n],
    getPageHtml: () => '',
    requireModule: o.requireModule || (n => ({ DTSGInitialData: { token: 'dtsg' }, LSD: { token: 'lsd' }, SiteData: { client_revision: 123 } })[n]),
    sleep: async (ms, kind) => { sleeps.push({ ms, kind }); if (env.hooks[kind]) env.hooks[kind](); },
    rng: o.rng || (() => 0.5),
    now: () => o.now || new Date(2026, 11, 10, 9, 0),
    emit: e => events.push(e),
  };
  env.engine = createEngine(env.deps);
  env.last = type => events.filter(e => e.type === type).pop();
  env.persisted = key => events.filter(e => e.type === 'persist' && e.key === key).pop();
  return env;
}
const L = (names, ids = []) => ({ usernames: names, ids });

test('dryRun reads all pages and reports matched vs notFollowing', async () => {
  const e = makeEnv({ following: users(5), pageSize: 2 });
  const r = await e.engine.dryRun(L(['u1', 'u3', 'ghost']));
  assert.strictEqual(r.followingCount, 5);
  assert.deepStrictEqual(r.matched.map(m => m.id), ['1', '3']);
  assert.deepStrictEqual(r.notFollowing, ['ghost']);
});

test('dryRun aborts with error state and makes no notFollowing claims when a page fails', async () => {
  const e = makeEnv({ following: users(5), pageSize: 2, failPage: 2 });
  const r = await e.engine.dryRun(L(['u1', 'ghost']));
  assert.ok(r.error);
  assert.strictEqual(r.notFollowing, undefined);
  assert.strictEqual(e.last('state').status, 'error');
});

test('start unfollows only after verify says gone; persists done and counter', async () => {
  const e = makeEnv({ following: users(2) });
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [2, 'finished']);
  assert.strictEqual(e.followed.size, 0);
  assert.deepStrictEqual(e.persisted('done').value.sort(), ['1', '2']);
  assert.deepStrictEqual(e.persisted('counter').value, { day: '2026-12-10', count: 2 });
});

test('start stops with error and does not mark done when verify still shows the account', async () => {
  const e = makeEnv({ following: users(2), graphql: 'stays' });
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [0, 'error']);
  assert.strictEqual(e.persisted('done'), undefined);
  assert.strictEqual(e.gql().length, 1);
});

test('start treats HTML-with-200 as failure, never as unfollowed', async () => {
  const e = makeEnv({ following: users(2), graphql: 'html' });
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [0, 'error']);
  assert.strictEqual(e.followed.size, 2);
});

test('start stops on blocked response; later targets are untouched', async () => {
  const e = makeEnv({ following: users(3), graphql: i => (i === 0 ? 'ok' : 'blocked') });
  const r = await e.engine.start(L(['u1', 'u2', 'u3']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [1, 'error']);
  assert.deepStrictEqual([...e.followed.keys()].sort(), ['2', '3']);
});

test('start returns capped when today is already at the cap, without calling graphql', async () => {
  const e = makeEnv({ following: users(2) });
  e.engine.hydrate({ done: [], counter: { day: '2026-12-10', count: 100 } });
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [0, 'capped']);
  assert.strictEqual(e.gql().length, 0);
});

test('start respects the cap mid-run', async () => {
  const e = makeEnv({ following: users(3) });
  const r = await e.engine.start(L(['u1', 'u2', 'u3']), { ...S, dailyCap: 2 });
  assert.deepStrictEqual([r.unfollowed, r.status], [2, 'capped']);
  assert.strictEqual(e.followed.size, 1);
});

test('hydrated done ids are skipped (no double unfollow after reload)', async () => {
  const e = makeEnv({ following: users(2) });
  e.engine.hydrate({ done: ['1'] });
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.strictEqual(r.unfollowed, 1);
  assert.strictEqual(e.gql().length, 1);
});

test('a new local day resets the counter', async () => {
  const e = makeEnv({ following: users(1) });
  e.engine.hydrate({ done: [], counter: { day: '2026-12-09', count: 100 } });
  const r = await e.engine.start(L(['u1']), S);
  assert.strictEqual(r.unfollowed, 1);
  assert.deepStrictEqual(e.persisted('counter').value, { day: '2026-12-10', count: 1 });
});

test('missing ds_user_id stops with a not-logged-in error and never calls graphql', async () => {
  const e = makeEnv({ cookies: { csrftoken: 'c' } });
  const r = await e.engine.start(L(['u1']), S);
  assert.strictEqual(r.status, 'error');
  assert.strictEqual(e.gql().length, 0);
  assert.ok(e.events.some(x => x.type === 'log' && /not logged in/i.test(x.msg)));
});

test('missing tokens everywhere stops with an error', async () => {
  const e = makeEnv({ requireModule: () => { throw new Error('nope'); } });
  e.deps.fetch = async (url, opts) => (new URL(url, 'https://x').pathname === '/' ? { ok: true, status: 200, text: async () => '<html></html>' } : e.fetch(url, opts));
  e.engine = createEngine(e.deps);
  const r = await e.engine.start(L(['u1']), S);
  assert.strictEqual(r.status, 'error');
  assert.strictEqual(e.gql().length, 0);
});

test('delays between unfollows stay within bounds and none follow the last one', async () => {
  const e = makeEnv({ following: users(3), rng: () => 0.5 });
  await e.engine.start(L(['u1', 'u2', 'u3']), S);
  const between = e.sleeps.filter(s => s.kind === 'between').map(s => s.ms);
  assert.deepStrictEqual(between, [50000, 50000]);
});

test('pause blocks until resume', async () => {
  const e = makeEnv({ following: users(1) });
  e.hooks.pause = () => e.engine.resume();
  e.engine.pause();
  const r = await e.engine.start(L(['u1']), S);
  assert.strictEqual(r.unfollowed, 1);
  assert.strictEqual(e.sleeps.filter(s => s.kind === 'pause').length, 1);
});

test('stop ends the run between accounts', async () => {
  const e = makeEnv({ following: users(3) });
  e.hooks.between = () => e.engine.stop();
  const r = await e.engine.start(L(['u1', 'u2', 'u3']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [1, 'stopped']);
});

test('setDocId changes the doc_id used in the next graphql body', async () => {
  const e = makeEnv({ following: users(2) });
  await e.engine.start(L(['u1']), S);
  assert.strictEqual(new URLSearchParams(e.gql()[0].opts.body).get('doc_id'), '27789106940691111');
  e.engine.setDocId('777');
  await e.engine.start(L(['u2']), S);
  assert.strictEqual(new URLSearchParams(e.gql()[1].opts.body).get('doc_id'), '777');
  assert.strictEqual(e.persisted('docId').value, '777');
});
