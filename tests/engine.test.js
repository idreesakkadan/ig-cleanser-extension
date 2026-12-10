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
      if (u.pathname.endsWith('/followers/')) {
        if (o.followersFail) return res(500, 'no');
        return res(200, JSON.stringify({ status: 'ok', users: o.followers || [] }));
      }
      if (u.pathname.includes('/friendships/create/')) {
        const id = u.pathname.split('/').filter(Boolean).pop();
        if (o.createMode === 'blocked') return res(400, '{"message":"feedback_required","status":"fail"}');
        if (o.createMode === 'ok' || o.createMode === undefined) { const f = (o.universe || users(20)).find(x => x.id === id); if (f) followed.set(id, f); return res(200, '{"status":"ok"}'); }
        return res(200, '{"status":"fail"}');
      }
      if (u.pathname.endsWith('/following/') && u.searchParams.has('query')) {
        const q = u.searchParams.get('query').toLowerCase();
        const list = [...followed.values()].filter(f => f.username.toLowerCase() === q);
        if (o.verify) return res(200, o.verify(list));
        return res(200, JSON.stringify({ status: 'ok', users: list }));
      }
      if (u.pathname.endsWith('/following/')) {
        pageReq++;
        if (o.pageReply) { const r = o.pageReply(pageReq); if (r !== undefined) return res(200, r); }
        if (o.failPage && pageReq === o.failPage) return res(500, 'boom');
        const all = [...followed.values()]; const start = Number(u.searchParams.get('max_id') || 0);
        const slice = all.slice(start, start + pageSize);
        const body = { status: 'ok', users: slice };
        if (start + pageSize < all.length) body.next_max_id = String(start + pageSize);
        return res(200, JSON.stringify(body));
      }
      if (u.pathname === '/api/graphql') {
        const mode = typeof o.graphql === 'function' ? o.graphql(gqlReq) : (o.graphql || 'ok'); gqlReq++;
        const id = JSON.parse(new URLSearchParams(opts.body).get('variables')).target_user_id;
        if (mode === 'throttled') return res(429, '{}');
        if (mode === 'hardblock') return res(200, '{"error":"feedback_required"}');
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
  const e = makeEnv({ following: users(3), graphql: i => (i === 0 ? 'ok' : 'hardblock') });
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

test('verify reply with status fail is not treated as unfollowed', async () => {
  const e = makeEnv({ following: users(2), graphql: 'stays', verify: () => '{"status":"fail","message":"Please wait"}' });
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [0, 'error']);
  assert.strictEqual(e.persisted('done'), undefined);
});

test('verify matches the numeric id even when the username in the reply changed', async () => {
  const e = makeEnv({ following: users(1), graphql: 'stays', verify: list => JSON.stringify({ status: 'ok', users: list.map(u => ({ ...u, username: 'renamed_' + u.username })) }) });
  const r = await e.engine.start(L(['u1']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [0, 'error']);
});

test('start while a run is active is rejected and does not double-unfollow', async () => {
  const e = makeEnv({ following: users(3) });
  let second;
  e.hooks.between = () => { e.engine.stop(); second = e.engine.start(L(['u1', 'u2', 'u3']), S); };
  const first = await e.engine.start(L(['u1', 'u2', 'u3']), S);
  assert.strictEqual(first.status, 'stopped');
  assert.strictEqual((await second).status, 'busy');
  assert.strictEqual(e.gql().length, 1);
});

test('pause while idle is ignored and the next run is not stuck', async () => {
  const e = makeEnv({ following: users(1) });
  e.engine.pause();
  const r = await e.engine.start(L(['u1']), S);
  assert.strictEqual(r.unfollowed, 1);
  assert.strictEqual(e.sleeps.filter(s => s.kind === 'pause').length, 0);
});

test('pause during a run waits for resume', async () => {
  const e = makeEnv({ following: users(2) });
  e.hooks.between = () => { e.engine.pause(); delete e.hooks.between; };
  e.hooks.pause = () => e.engine.resume();
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.strictEqual(r.unfollowed, 2);
  assert.ok(e.sleeps.filter(s => s.kind === 'pause').length >= 1);
});

test('unsafe settings are clamped: delay floor and cap ceiling', async () => {
  const e = makeEnv({ following: users(2), rng: () => 0 });
  await e.engine.start(L(['u1', 'u2']), { minDelaySec: 1, maxDelaySec: 2, dailyCap: 100000 });
  assert.ok(e.sleeps.filter(s => s.kind === 'between').every(s => s.ms >= 20000));
  const e2 = makeEnv({ following: users(1) });
  e2.engine.hydrate({ done: [], counter: { day: '2026-12-10', count: 150 } });
  const r = await e2.engine.start(L(['u1']), { minDelaySec: 30, maxDelaySec: 70, dailyCap: 100000 });
  assert.strictEqual(r.status, 'capped');
});

test('dryRun errors when the Following list is cut off by the page limit', async () => {
  const e = makeEnv({ following: users(101), pageSize: 1 });
  const r = await e.engine.dryRun(L(['ghost']));
  assert.ok(r.error);
  assert.strictEqual(r.notFollowing, undefined);
});

test('a Following page without a users array is an error, not an empty page', async () => {
  const e = makeEnv({ following: users(3), pageReply: n => (n === 1 ? '{"status":"fail"}' : undefined) });
  const r = await e.engine.dryRun(L(['u1']));
  assert.ok(r.error);
  assert.strictEqual(r.notFollowing, undefined);
});

test('emitState re-emits the live status', async () => {
  const e = makeEnv({ following: users(1) });
  e.engine.emitState();
  assert.strictEqual(e.last('state').status, 'idle');
  await e.engine.start(L(['u1']), S);
  e.engine.emitState();
  assert.strictEqual(e.last('state').status, 'finished');
});

test('stop interrupts the gap sleep immediately', async () => {
  const e = makeEnv({ following: users(3) });
  e.deps.sleep = async (ms, kind) => { e.sleeps.push({ ms, kind }); if (kind === 'between') return new Promise(() => {}); };
  e.engine = require('../src/page/engine.js').createEngine(e.deps);
  const run = e.engine.start(L(['u1', 'u2', 'u3']), S);
  while (!e.sleeps.some(s => s.kind === 'between')) await new Promise(r => setImmediate(r));
  e.engine.stop();
  assert.strictEqual((await run).status, 'stopped');
});

test('hydrate is ignored while a run is active (a stale re-sync must not erase progress)', async () => {
  const e = makeEnv({ following: users(3) });
  e.hooks.between = () => e.engine.hydrate({ done: [], counter: null });
  await e.engine.start(L(['u1', 'u2', 'u3']), S);
  assert.deepStrictEqual(e.persisted('done').value.sort(), ['1', '2', '3']);
});

test('a throttle triggers a cooldown, then the same account is retried and the run continues', async () => {
  const e = makeEnv({ following: users(3), graphql: i => (i === 1 ? 'throttled' : 'ok') });
  const r = await e.engine.start(L(['u1', 'u2', 'u3']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [3, 'finished']);
  assert.strictEqual(e.followed.size, 0);
  const cd = e.sleeps.filter(s => s.kind === 'cooldown');
  assert.deepStrictEqual(cd.map(s => s.ms), [15 * 60 * 1000]);
  assert.ok(e.events.some(x => x.type === 'state' && x.status === 'cooldown'));
  assert.strictEqual(e.gql().length, 4); // u1, u2 (throttled), u2 retry, u3
});

test('after a throttle the gaps between unfollows are doubled for the rest of the run', async () => {
  const e = makeEnv({ following: users(4), rng: () => 0.5, graphql: i => (i === 1 ? 'throttled' : 'ok') });
  await e.engine.start(L(['u1', 'u2', 'u3', 'u4']), S);
  const between = e.sleeps.filter(s => s.kind === 'between').map(s => s.ms);
  assert.deepStrictEqual(between, [50000, 100000, 100000]);
});

test('second throttle waits 45 min with tripled gaps; a third throttle stops the run', async () => {
  const e = makeEnv({ following: users(4), rng: () => 0.5, graphql: i => (i === 0 ? 'ok' : i <= 3 ? 'throttled' : 'ok') });
  const r = await e.engine.start(L(['u1', 'u2', 'u3', 'u4']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [1, 'error']);
  assert.deepStrictEqual(e.sleeps.filter(s => s.kind === 'cooldown').map(s => s.ms), [15 * 60000, 45 * 60000]);
  assert.ok(e.events.some(x => x.type === 'log' && /24.?48/.test(x.msg)));
  assert.ok(e.followed.has('2'));
});

test('a hard block never triggers a cooldown or retry', async () => {
  const e = makeEnv({ following: users(3), graphql: () => 'hardblock' });
  const r = await e.engine.start(L(['u1', 'u2', 'u3']), S);
  assert.deepStrictEqual([r.unfollowed, r.status], [0, 'error']);
  assert.strictEqual(e.sleeps.filter(s => s.kind === 'cooldown').length, 0);
  assert.strictEqual(e.gql().length, 1);
});

test('stop during a cooldown ends the run without retrying', async () => {
  const e = makeEnv({ following: users(2), graphql: () => 'throttled' });
  e.hooks.cooldown = () => e.engine.stop();
  const r = await e.engine.start(L(['u1', 'u2']), S);
  assert.strictEqual(r.status, 'stopped');
  assert.strictEqual(e.gql().length, 1);
});

test('loadAccounts keeps names, private flag and follows-you-back, and emits them', async () => {
  const following = [{ id: '1', username: 'a', full_name: 'Aa', is_private: true, is_verified: false }, { id: '2', username: 'b', full_name: 'Bb', is_private: false, is_verified: true }];
  const e = makeEnv({ following, followers: [{ id: '2', username: 'b' }] });
  const r = await e.engine.loadAccounts();
  assert.deepStrictEqual(r.accounts, [
    { id: '1', username: 'a', fullName: 'Aa', isPrivate: true, verified: false, followsBack: false },
    { id: '2', username: 'b', fullName: 'Bb', isPrivate: false, verified: true, followsBack: true }]);
  assert.strictEqual(r.followersKnown, true);
  assert.deepStrictEqual(e.last('accounts').accounts, r.accounts);
  assert.strictEqual(e.last('state').status, 'idle');
});

test('loadAccounts still returns the list when Followers cannot be read (followsBack unknown)', async () => {
  const e = makeEnv({ following: users(2), followersFail: true });
  const r = await e.engine.loadAccounts();
  assert.strictEqual(r.followersKnown, false);
  assert.ok(r.accounts.every(a => a.followsBack === null));
  assert.ok(e.events.some(x => x.type === 'log' && x.level === 'warn' && /followers/i.test(x.msg)));
});

test('loadAccounts fails cleanly when the Following list fails', async () => {
  const e = makeEnv({ following: users(3), pageSize: 2, failPage: 2 });
  const r = await e.engine.loadAccounts();
  assert.ok(r.error);
  assert.strictEqual(e.last('state').status, 'error');
});

test('start emits current and unfollowed events for each verified account', async () => {
  const e = makeEnv({ following: users(2) });
  await e.engine.start(L(['u1', 'u2']), S);
  assert.deepStrictEqual(e.events.filter(x => x.type === 'current').map(x => [x.username, x.n, x.total]), [['u1', 1, 2], ['u2', 2, 2]]);
  assert.deepStrictEqual(e.events.filter(x => x.type === 'unfollowed').map(x => [x.id, x.username]), [['1', 'u1'], ['2', 'u2']]);
});

test('refollow follows again, verifies against the Following list, and frees the id for a later run', async () => {
  const e = makeEnv({ following: users(2) });
  await e.engine.start(L(['u1']), S);
  assert.ok(!e.followed.has('1'));
  const r = await e.engine.refollow({ id: '1', username: 'u1' });
  assert.strictEqual(r.ok, true);
  assert.ok(e.followed.has('1'));
  assert.deepStrictEqual(e.last('refollowed'), { type: 'refollowed', id: '1', username: 'u1', ok: true, detail: 'followed again (verified)' });
  assert.ok(!e.persisted('done').value.includes('1'));
});

test('refollow reports failure when Instagram refuses or the account does not show up', async () => {
  const e = makeEnv({ following: users(1), createMode: 'fail' });
  const r = await e.engine.refollow({ id: '9', username: 'zed' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(e.last('refollowed').ok, false);
  const b = makeEnv({ following: users(1), createMode: 'blocked' });
  assert.strictEqual((await b.engine.refollow({ id: '9', username: 'zed' })).ok, false);
});

test('refollow is refused while a run is active', async () => {
  const e = makeEnv({ following: users(2) });
  e.hooks.between = async () => {};
  let during;
  e.hooks.verify = () => { during = e.engine.refollow({ id: '2', username: 'u2' }); };
  await e.engine.start(L(['u1']), S);
  const r = await during;
  assert.strictEqual(r.ok, false);
  assert.ok(/run is active/i.test(r.detail));
});
