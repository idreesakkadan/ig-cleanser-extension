(function (root) {
  const core = (typeof module !== 'undefined' && module.exports)
    ? Object.assign({}, require('../core/planner.js'), require('../core/protocol.js'))
    : root.IGC;

  function createEngine(deps) {
    const { matchTargets, nextDelayMs, bumpCounter, remainingToday, clampSettings, buildUnfollowBody, classifyUnfollowResponse, APP_ID, ASBD_ID, FRIENDLY_NAME } = core;
    let done = new Set(); let counter = null; let docId = core.DEFAULT_DOC_ID;
    let paused = false; let stopped = false; let tokens = null;
    let running = false; let status = 'idle'; let wake = null;
    const COOLDOWNS_MS = [15 * 60000, 45 * 60000]; // after throttle #1, #2; a 3rd throttle stops the run

    const emit = e => deps.emit(e);
    const log = (level, msg) => emit({ type: 'log', level, msg, ts: deps.now().getTime() });
    const state = st => { status = st; emit({ type: 'state', status: st }); };
    const persist = (key, value) => emit({ type: 'persist', key, value });
    const jitter = (a, b) => nextDelayMs(deps.rng, a, b);

    function getTokens() {
      if (tokens) return tokens;
      let dtsg, lsd, rev;
      try { dtsg = deps.requireModule('DTSGInitialData').token; } catch (e) {}
      try { lsd = deps.requireModule('LSD').token; } catch (e) {}
      try { rev = deps.requireModule('SiteData').client_revision; } catch (e) {}
      const grab = html => {
        dtsg = dtsg || (html.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"/) || html.match(/"dtsg":\{"token":"([^"]+)"/) || [])[1];
        lsd = lsd || (html.match(/"LSD",\[\],\{"token":"([^"]+)"/) || [])[1];
        rev = rev || (html.match(/"client_revision":(\d+)/) || [])[1];
      };
      return (async () => {
        if (!dtsg || !lsd) grab(deps.getPageHtml() || '');
        if (!dtsg || !lsd) { const r = await deps.fetch('/', { credentials: 'same-origin' }); grab(await r.text()); }
        if (!dtsg || !lsd) throw new Error('could not find the session tokens (fb_dtsg / lsd) on the page');
        tokens = { dtsg, lsd, rev: rev ? String(rev) : undefined };
        return tokens;
      })();
    }

    function session() {
      const me = deps.getCookie('ds_user_id'); const csrf = deps.getCookie('csrftoken');
      if (!me || !csrf) throw new Error('not logged in (open instagram.com and log in)');
      return { me, csrf, headers: { 'X-CSRFToken': csrf, 'X-IG-App-ID': APP_ID, 'X-ASBD-ID': ASBD_ID, 'X-Requested-With': 'XMLHttpRequest' } };
    }

    async function fetchList(s, kind) {
      const label = kind === 'followers' ? 'Followers' : 'Following';
      const out = []; let maxId = ''; let pages = 0;
      log('info', `Reading your ${label} list…`);
      while (pages < 100) {
        const r = await deps.fetch(`/api/v1/friendships/${s.me}/${kind}/?count=200` + (maxId ? `&max_id=${maxId}` : ''), { headers: s.headers, credentials: 'include' });
        if (!r.ok) throw new Error(`${label} list request failed (HTTP ${r.status})`);
        const j = JSON.parse(await r.text());
        if (j.status !== 'ok' || !Array.isArray(j.users)) throw new Error(`${label} list reply was not valid (Instagram may be rate-limiting or you are logged out)`);
        for (const u of j.users) out.push({ id: String(u.pk || u.id), username: u.username, fullName: u.full_name || '', isPrivate: !!u.is_private, verified: !!u.is_verified });
        pages++;
        log('info', `${label}: ${out.length} read so far`);
        if (!j.next_max_id) return out;
        maxId = j.next_max_id;
        await deps.sleep(jitter(1500, 3000), 'page');
      }
      throw new Error(`${label} list is too large to read completely (page limit reached); stopping instead of guessing`);
    }
    const fetchFollowing = s => fetchList(s, 'following');

    async function stillFollowing(s, username, id) {
      const r = await deps.fetch(`/api/v1/friendships/${s.me}/following/?count=50&query=${encodeURIComponent(username)}&search_surface=follow_list_page`, { headers: s.headers, credentials: 'include' });
      if (!r.ok) throw new Error(`verification request failed (HTTP ${r.status})`);
      const j = JSON.parse(await r.text());
      if (j.status !== 'ok' || !Array.isArray(j.users)) throw new Error('verification reply was not valid, so the unfollow could not be confirmed');
      return j.users.some(u => String(u.pk || u.id) === String(id) || String(u.username).toLowerCase() === username.toLowerCase());
    }

    async function dryRun(list) {
      state('dryrun');
      try {
        const s = session();
        const following = await fetchFollowing(s);
        const m = matchTargets(following, list);
        log('info', `Dry-run: you follow ${following.length}; ${m.matched.length} of your list are still followed; ${m.notFollowing.length} not found in your Following list.`);
        state('idle');
        return { followingCount: following.length, matched: m.matched, notFollowing: m.notFollowing };
      } catch (e) {
        log('error', 'Dry-run failed: ' + e.message); state('error');
        return { error: e.message };
      }
    }

    async function loadAccounts() {
      if (running) return { error: 'A run is active. Stop it before reloading your list.' };
      state('loading');
      let s, following;
      try { s = session(); following = await fetchFollowing(s); }
      catch (e) { log('error', 'Could not load your Following list: ' + e.message); state('error'); return { error: e.message }; }
      let back = null;
      try { back = new Set((await fetchList(s, 'followers')).map(f => f.id)); }
      catch (e) { log('warn', `Could not read your Followers list (${e.message}), so "follows you back" is unknown.`); }
      const accounts = following.map(f => ({ id: f.id, username: f.username, fullName: f.fullName, isPrivate: f.isPrivate, verified: f.verified, followsBack: back ? back.has(f.id) : null }));
      log('info', `Loaded ${accounts.length} accounts you follow.`);
      state('idle');
      emit({ type: 'accounts', accounts, followersKnown: !!back, ts: deps.now().getTime() });
      return { accounts, followersKnown: !!back };
    }

    async function refollow(t) {
      const fail = detail => { log('error', `Could not follow ${t.username} again: ${detail}`); emit({ type: 'refollowed', id: t.id, username: t.username, ok: false, detail }); return { ok: false, detail }; };
      if (running) return fail('Cannot undo while a run is active. Stop the run first.');
      try {
        const s = session();
        const r = await deps.fetch(`/api/v1/friendships/create/${t.id}/`, { method: 'POST', credentials: 'include', headers: Object.assign({}, s.headers, { 'content-type': 'application/x-www-form-urlencoded' }), body: '' });
        const text = await r.text();
        let j = null; try { j = JSON.parse(text); } catch (e) {}
        if (!r.ok || !j || j.status !== 'ok') return fail(`Instagram refused (HTTP ${r.status})`);
        await deps.sleep(jitter(1500, 2500), 'verify');
        if (!(await stillFollowing(s, t.username, t.id))) return fail('Instagram said OK but the account does not show in your Following list');
      } catch (e) { return fail(e.message); }
      done.delete(String(t.id)); persist('done', [...done]);
      counter = bumpCounter(counter, deps.now()); persist('counter', counter);
      log('info', `followed ${t.username} again (verified)`);
      const detail = 'followed again (verified)';
      emit({ type: 'refollowed', id: t.id, username: t.username, ok: true, detail });
      return { ok: true, detail };
    }

    async function unfollowOne(s, t, target) {
      const body = buildUnfollowBody({ me: s.me, dtsg: t.dtsg, lsd: t.lsd, rev: t.rev, id: target.id, docId });
      const r = await deps.fetch('/api/graphql', { method: 'POST', credentials: 'same-origin', body, headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-csrftoken': s.csrf, 'x-fb-friendly-name': FRIENDLY_NAME, 'x-fb-lsd': t.lsd, 'x-ig-app-id': APP_ID, 'x-asbd-id': ASBD_ID } });
      const c = classifyUnfollowResponse(r.status, await r.text());
      if (c.outcome !== 'ok') return c;
      await deps.sleep(jitter(1500, 2500), 'verify');
      if (await stillFollowing(s, target.username, target.id)) return { outcome: 'failed', detail: 'Instagram said OK but you still follow this account (the unfollow request id may be stale: try Learn doc_id)' };
      return { outcome: 'ok', detail: 'verified' };
    }

    async function run(list, settings) {
      const finish = (unfollowed, status, msg) => { if (msg) log(status === 'error' ? 'error' : 'info', msg); state(status); return { unfollowed, status }; };
      let s, t, todo, total;
      try {
        state('running');
        s = session(); t = await getTokens();
        const m = matchTargets(await fetchFollowing(s), list);
        todo = m.matched.filter(x => !done.has(x.id)); total = todo.length;
        log('info', `Starting: ${total} accounts to unfollow (${m.matched.length - total} already done, ${m.notFollowing.length} not followed).`);
      } catch (e) { return finish(0, 'error', 'Cannot start: ' + e.message); }
      let n = 0; let throttles = 0;
      for (let i = 0; i < todo.length; i++) {
        while (paused && !stopped) await deps.sleep(500, 'pause');
        if (stopped) return finish(n, 'stopped', 'Stopped.');
        if (remainingToday(counter, settings.dailyCap, deps.now()) === 0) return finish(n, 'capped', `Daily cap (${settings.dailyCap}) reached. Come back tomorrow.`);
        const target = todo[i];
        emit({ type: 'current', username: target.username, n: n + 1, total });
        let res;
        try { res = await unfollowOne(s, t, target); } catch (e) { res = { outcome: 'failed', detail: e.message }; }
        if (res.outcome === 'throttled') {
          throttles++;
          if (throttles > COOLDOWNS_MS.length) return finish(n, 'error', `Stopped at ${target.username}: Instagram kept rate-limiting (${throttles} times). Wait 24-48 hours before running again.`);
          const mins = COOLDOWNS_MS[throttles - 1] / 60000;
          log('warn', `Instagram is rate-limiting (${res.detail}). Cooling down for ${mins} min, then retrying ${target.username} at ${throttles + 1}x slower pace. Press Stop to cancel.`);
          state('cooldown');
          await Promise.race([deps.sleep(COOLDOWNS_MS[throttles - 1], 'cooldown'), new Promise(r => { wake = r; })]); wake = null;
          if (stopped) return finish(n, 'stopped', 'Stopped.');
          state('running');
          i--; continue;
        }
        if (res.outcome !== 'ok') return finish(n, 'error', `Stopped at ${target.username}: ${res.detail}`);
        done.add(target.id); counter = bumpCounter(counter, deps.now()); n++;
        persist('done', [...done]); persist('counter', counter);
        emit({ type: 'unfollowed', id: target.id, username: target.username, ts: deps.now().getTime() });
        emit({ type: 'progress', done: done.size, total, today: counter.count });
        log('info', `unfollowed ${target.username} (verified) [${n}/${total}]`);
        if (i < todo.length - 1) {
          if (remainingToday(counter, settings.dailyCap, deps.now()) === 0) return finish(n, 'capped', `Daily cap (${settings.dailyCap}) reached. Come back tomorrow.`);
          await Promise.race([deps.sleep(jitter(settings.minDelaySec * 1000, settings.maxDelaySec * 1000) * (throttles + 1), 'between'), new Promise(r => { wake = r; })]); wake = null;
        }
      }
      return finish(n, 'finished', `Finished: ${n} unfollowed this run.`);
    }

    async function start(list, settings) {
      if (running) { log('warn', 'A run is already active. Stop it and wait for it to end before starting again.'); return { unfollowed: 0, status: 'busy' }; }
      running = true; stopped = false; paused = false;
      try { return await run(list, clampSettings(settings)); } finally { running = false; wake = null; }
    }

    return {
      dryRun, start, loadAccounts, refollow, emitState() { state(status); },
      pause() { if (!running) return; paused = true; state('paused'); },
      resume() { if (!running || !paused) return; paused = false; state('running'); },
      stop() { stopped = true; paused = false; if (wake) wake(); },
      hydrate(st) { if (running) return; done = new Set((st && st.done) || []); counter = (st && st.counter) || null; if (st && st.docId) docId = st.docId; },
      setDocId(id) { docId = id; persist('docId', id); log('info', 'doc_id updated to ' + id); },
    };
  }

  const api = { createEngine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
