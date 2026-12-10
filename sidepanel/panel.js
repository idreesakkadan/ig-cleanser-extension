(function () {
  const $ = id => document.getElementById(id);
  const H = IGC;
  const LABELS = { idle: 'Ready', running: 'Running', paused: 'Paused', cooldown: 'Cooling down', finished: 'Finished', capped: 'Daily limit reached', stopped: 'Stopped', error: 'Stopped', loading: 'Loading', dryrun: 'Checking' };
  const S = {
    accounts: [], followersKnown: false, sel: new Set(), filter: 'all', search: '', pace: 'balanced', cap: 100,
    status: 'idle', run: { done: 0, total: 0, current: '', slowed: false }, history: [], view: 'select', tabId: null, learning: false,
    shownLimit: 400,
  };
  let confirmTimer = null;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const active = () => ['running', 'paused', 'cooldown'].includes(S.status);
  const save = o => chrome.storage.local.set(o);

  async function findTab() {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    const ok = t && t.url && t.url.startsWith('https://www.instagram.com/');
    $('notice').hidden = !!ok;
    S.tabId = ok ? t.id : null;
    return S.tabId;
  }
  async function send(cmd) {
    if (!(await findTab())) return false;
    try { await chrome.tabs.sendMessage(S.tabId, { type: 'igc-cmd', cmd }); return true; }
    catch (e) { banner('Could not reach the Instagram tab. Reload instagram.com and try again.'); return false; }
  }
  function banner(text) { const b = $('banner'); b.textContent = text || ''; b.hidden = !text; }

  function addLog(level, msg, ts) {
    const d = document.createElement('div'); d.className = level;
    d.textContent = `${new Date(ts || Date.now()).toLocaleTimeString()}  ${msg}`;
    const box = $('log'); box.appendChild(d); box.scrollTop = box.scrollHeight;
  }

  // ---------- rendering ----------
  function showView(v) {
    S.view = v;
    for (const id of ['select', 'run', 'history']) { $('view-' + id).hidden = id !== v; $('tab-' + id).classList.toggle('on', id === v); $('tab-' + id).setAttribute('aria-selected', id === v); }
    render();
  }
  function renderStatus() {
    const p = $('status'); p.textContent = LABELS[S.status] || S.status; p.className = 'pill ' + S.status;
    $('hcount').textContent = `(${S.history.length})`;
  }
  function hue(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  function noteFor(a) {
    const parts = [];
    if (a.isPrivate) parts.push('Private');
    if (a.followsBack === false) parts.push("Doesn't follow you back"); else if (a.followsBack === true) parts.push('Follows you');
    return parts.join(' · ') || (a.fullName ? '' : '');
  }
  function syncAdv() {
    const sel = $('pace2');
    if (!sel.options.length) sel.innerHTML = Object.values(H.PACES).map(p => `<option value="${p.id}">${p.label} (${p.min}–${p.max} s)</option>`).join('');
    sel.value = S.pace; $('cap2').value = S.cap;
  }
  function renderSelect() {
    syncAdv();
    const has = S.accounts.length > 0;
    $('empty').hidden = has; $('picker').hidden = !has;
    if (!has) return;
    const shown = H.filterAccounts(S.accounts, { filter: S.filter, search: S.search, sel: S.sel });
    const defs = [['all', 'All ' + S.accounts.length], ['nb', "Doesn't follow back"], ['pr', 'Private'], ['sel', 'Selected ' + S.sel.size]];
    $('chips').innerHTML = defs.map(([id, label]) => `<button class="chip${S.filter === id ? ' on' : ''}" data-f="${id}"${id === 'nb' && !S.followersKnown ? ' disabled title="Followers list could not be read"' : ''}>${esc(label)}</button>`).join('');
    const cut = shown.slice(0, S.shownLimit);
    $('shown').textContent = shown.length > cut.length ? `${cut.length} of ${shown.length} shown` : `${shown.length} shown`;
    $('list').innerHTML = shown.length ? cut.map(a => {
      const on = S.sel.has(a.id);
      return `<button class="row${on ? ' sel' : ''}" data-id="${esc(a.id)}" aria-pressed="${on}"><span class="box">${on ? '✓' : ''}</span><span class="av" style="background:hsl(${hue(a.username)} 45% 38%)">${esc(a.username[0].toUpperCase())}</span><span class="who"><b>${esc(a.username)}${a.verified ? ' ✔' : ''}</b><span>${esc([a.fullName, noteFor(a)].filter(Boolean).join(' · '))}</span></span></button>`;
    }).join('') + (shown.length > cut.length ? '<button class="small" id="more" style="margin:8px 12px">Show more</button>' : '') : '<p class="muted pad" style="padding:12px">No accounts match.</p>';
    $('paces').innerHTML = Object.values(H.PACES).map(p => `<button class="seg${S.pace === p.id ? ' on' : ''}" data-p="${p.id}">${p.label}<br><span style="font-weight:400;font-size:11px">${p.min}–${p.max} s</span></button>`).join('');
    $('pace-note').textContent = H.pace(S.pace).note;
    $('cap').value = S.cap;
    const n = S.sel.size; const b = $('start');
    if (!b.classList.contains('confirm')) b.textContent = n ? `Start unfollowing ${n}` : 'Select accounts to start';
    b.disabled = !n || active();
    $('eta').textContent = active() ? 'A run is in progress.' : n ? `About ${H.estimateMinutes(n, S.pace)} min · daily limit ${S.cap} · every unfollow is verified` : '';
  }
  function renderRun() {
    const { done, total } = S.run; const pct = total ? Math.round(done / total * 100) : 0;
    $('done-n').textContent = done; $('total-n').textContent = total;
    $('bar-fill').style.width = pct + '%'; $('bar').setAttribute('aria-valuenow', pct);
    const left = Math.max(0, total - done); const p = H.pace(S.pace);
    const eta = H.formatEta(left * p.avg * (S.run.slowed ? 2 : 1));
    const st = S.status;
    $('run-line').textContent = st === 'running' ? `Unfollowing @${S.run.current || '…'}, then waiting about ${Math.round(p.avg * (S.run.slowed ? 2 : 1))} s. ${left ? eta + ' left.' : ''}`
      : st === 'paused' ? 'Paused. Nothing is sent until you resume.'
      : st === 'cooldown' ? 'Waiting out the rate limit.'
      : st === 'loading' ? 'Reading your accounts…'
      : total ? 'Run ended.' : 'Pick accounts on the Select tab, then press Start.';
    $('cool').hidden = st !== 'cooldown';
    const ended = ['finished', 'capped', 'stopped', 'error'].includes(st) && total > 0;
    const f = $('finished'); f.hidden = !(st === 'finished' || st === 'capped');
    f.textContent = st === 'capped' ? `Daily limit reached after ${done} accounts. Come back tomorrow and press Start; it continues where it left off.` : `Finished. ${done} of ${total} accounts were unfollowed and checked. See History to export or undo.`;
    $('pause').hidden = !active(); $('stop').hidden = !active(); $('pause').textContent = st === 'paused' ? 'Resume' : 'Pause';
    $('again').hidden = !ended;
    $('sf-slow').textContent = S.run.slowed ? 'Active: half speed' : 'On'; $('sf-cap').textContent = S.cap;
  }
  function renderHistory() {
    const h = S.history; const live = h.filter(x => !x.undone).length;
    $('h-sum').textContent = `${live} unfollowed${h.length - live ? `, ${h.length - live} followed again` : ''}`;
    const rows = h.slice().reverse().slice(0, 300);
    $('h-list').innerHTML = rows.length ? rows.map(x => `<div class="hrow"><span class="who"><b>@${esc(x.username)}</b><span>${x.undone ? 'Followed again' : 'Unfollowed and verified'} · ${esc(new Date(x.ts).toLocaleString())}</span></span><button class="small" data-undo="${esc(x.id)}"${x.undone || active() ? ' disabled' : ''}>${x.undone ? 'Done' : 'Undo'}</button></div>`).join('') : '<p class="muted" style="padding:12px">Nothing yet. Unfollowed accounts will appear here.</p>';
  }
  function render() { renderStatus(); if (S.view === 'select') renderSelect(); if (S.view === 'run') renderRun(); if (S.view === 'history') renderHistory(); }

  // ---------- actions ----------
  const persistPrefs = () => save({ sel: [...S.sel], pace: S.pace, cap: S.cap });
  function setSel(fn) { fn(S.sel); persistPrefs(); renderSelect(); }

  $('tab-select').onclick = () => showView('select'); $('tab-run').onclick = () => showView('run'); $('tab-history').onclick = () => showView('history');
  $('intro-ok').onclick = () => { $('intro').hidden = true; save({ introSeen: true }); };
  $('load').onclick = $('reload').onclick = async () => { banner(''); await send({ cmd: 'loadAccounts' }); };
  $('search').oninput = e => { S.search = e.target.value; S.shownLimit = 400; renderSelect(); };
  $('chips').onclick = e => { const f = e.target.closest('[data-f]'); if (f && !f.disabled) { S.filter = f.dataset.f; S.shownLimit = 400; renderSelect(); } };
  $('paces').onclick = e => { const p = e.target.closest('[data-p]'); if (p) { S.pace = p.dataset.p; persistPrefs(); renderSelect(); } };
  $('list').onclick = e => {
    if (e.target.id === 'more') { S.shownLimit += 400; renderSelect(); return; }
    const r = e.target.closest('[data-id]'); if (!r) return;
    setSel(s => { s.has(r.dataset.id) ? s.delete(r.dataset.id) : s.add(r.dataset.id); });
  };
  $('sel-shown').onclick = () => setSel(s => H.filterAccounts(S.accounts, { filter: S.filter, search: S.search, sel: S.sel }).forEach(a => s.add(a.id)));
  $('sel-clear').onclick = () => setSel(s => s.clear());
  $('pace2').onchange = e => { S.pace = e.target.value; persistPrefs(); renderSelect(); };
  $('cap2').onchange = e => { S.cap = IGC.clampSettings({ dailyCap: e.target.value }).dailyCap; persistPrefs(); renderSelect(); };
  $('cap').onchange = e => { S.cap = IGC.clampSettings({ dailyCap: e.target.value }).dailyCap; persistPrefs(); renderSelect(); };

  $('start').onclick = async () => {
    const b = $('start'); const n = S.sel.size; if (!n || active()) return;
    if (!b.classList.contains('confirm')) {
      b.classList.add('confirm'); b.textContent = `Tap again to unfollow ${n} accounts`;
      confirmTimer = setTimeout(() => { b.classList.remove('confirm'); renderSelect(); }, 6000); return;
    }
    clearTimeout(confirmTimer); b.classList.remove('confirm');
    S.run = { done: 0, total: n, current: '', slowed: false }; banner('');
    const ok = await send({ cmd: 'start', list: { ids: [...S.sel], usernames: [] }, settings: H.paceSettings(S.pace, S.cap) });
    if (ok) showView('run'); else renderSelect();
  };
  $('pause').onclick = () => send({ cmd: S.status === 'paused' ? 'resume' : 'pause' });
  $('stop').onclick = () => send({ cmd: 'stop' });
  $('again').onclick = () => { S.status = 'idle'; showView('select'); };
  $('h-list').onclick = e => {
    const u = e.target.closest('[data-undo]'); if (!u || u.disabled) return;
    const x = S.history.find(h => h.id === u.dataset.undo && !h.undone); if (!x) return;
    u.disabled = true; u.textContent = '…'; send({ cmd: 'refollow', target: { id: x.id, username: x.username } });
  };
  function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; a.click(); }
  $('export').onclick = () => download('unfollow-history.csv', H.historyToCsv(S.history));
  $('export-log').onclick = async () => { const { log = [] } = await chrome.storage.local.get('log'); download('cleanser-log.txt', log.map(x => `${new Date(x.ts).toISOString()} [${x.level}] ${x.msg}`).join('\n')); };

  // Advanced
  $('file').onchange = async e => { const f = e.target.files[0]; if (f) $('list-text').value = await f.text(); };
  $('apply').onclick = () => {
    const l = H.parseList($('list-text').value); const names = new Set(l.usernames); const ids = new Set(l.ids); let hit = 0;
    setSel(s => { for (const a of S.accounts) if (names.has(a.username.toLowerCase()) || ids.has(a.id)) { s.add(a.id); hit++; } });
    $('apply-note').textContent = S.accounts.length ? `${hit} of ${l.usernames.length + l.ids.length} matched accounts you follow and were selected.` : 'Load your accounts first.';
  };
  // Work straight from a pasted/uploaded list, without loading accounts first
  const pasted = () => { const l = H.parseList($('list-text').value); return { ids: l.ids, usernames: l.usernames, n: l.ids.length + l.usernames.length }; };
  $('dry-list').onclick = async () => {
    const l = pasted(); if (!l.n) { $('list-note').textContent = 'Paste or choose a list first.'; return; }
    $('list-note').textContent = `Checking ${l.n} accounts against your Following list… see the Technical log on the Run tab.`;
    await send({ cmd: 'dryRun', list: { ids: l.ids, usernames: l.usernames } });
  };
  $('start-list').onclick = async () => {
    const b = $('start-list'); const l = pasted(); if (active()) return;
    if (!l.n) { $('list-note').textContent = 'Paste or choose a list first.'; return; }
    if (!b.classList.contains('confirm')) {
      b.classList.add('confirm'); b.textContent = `Tap again to unfollow up to ${l.n}`;
      setTimeout(() => { b.classList.remove('confirm'); b.textContent = 'Start from this list'; }, 6000); return;
    }
    b.classList.remove('confirm'); b.textContent = 'Start from this list';
    S.run = { done: 0, total: l.n, current: '', slowed: false }; banner('');
    if (await send({ cmd: 'start', list: { ids: l.ids, usernames: l.usernames }, settings: H.paceSettings(S.pace, S.cap) })) showView('run');
  };
  $('dry').onclick = () => send({ cmd: 'dryRun', list: { ids: [...S.sel], usernames: [] } });
  $('learn').onclick = async () => {
    S.learning = !S.learning;
    if (await send({ cmd: S.learning ? 'learnOn' : 'learnOff' })) $('learn').textContent = 'Learn doc_id: ' + (S.learning ? 'ON' : 'off'); else S.learning = !S.learning;
  };

  // ---------- events from the page ----------
  chrome.runtime.onMessage.addListener(msg => {
    if (!msg || msg.type !== 'igc-evt') return;
    const e = msg.evt;
    if (e.type === 'log') {
      addLog(e.level, e.msg, e.ts);
      if (e.level === 'error') banner(H.plainMessage(e.msg)); else if (e.level === 'warn' && /rate-limiting/i.test(e.msg)) S.run.slowed = true;
    }
    if (e.type === 'state') { S.status = e.status; if (e.status === 'running') banner(''); render(); }
    if (e.type === 'accounts') {
      S.accounts = e.accounts; S.followersKnown = e.followersKnown;
      const have = new Set(S.accounts.map(a => a.id)); S.sel = new Set([...S.sel].filter(id => have.has(id)));
      save({ accounts: S.accounts, followersKnown: S.followersKnown }); persistPrefs(); render();
    }
    if (e.type === 'current') { S.run.current = e.username; S.run.total = e.total; render(); }
    if (e.type === 'unfollowed') { S.run.done++; S.sel.delete(String(e.id)); persistPrefs(); render(); }
    if (e.type === 'refollowed') { if (!e.ok) banner(`Could not follow @${e.username} again. ${H.plainMessage(e.detail)}`); }
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'local' && ch.history) { S.history = ch.history.newValue || []; render(); }
  });
  chrome.tabs.onActivated.addListener(findTab);

  (async function init() {
    const st = await chrome.storage.local.get(['accounts', 'followersKnown', 'sel', 'pace', 'cap', 'history', 'status', 'log', 'introSeen']);
    S.accounts = st.accounts || []; S.followersKnown = !!st.followersKnown; S.sel = new Set(st.sel || []);
    if (st.pace) S.pace = st.pace; if (st.cap) S.cap = st.cap; S.history = st.history || [];
    (st.log || []).slice(-200).forEach(x => addLog(x.level, x.msg, x.ts));
    S.status = st.status && ['idle', 'finished', 'capped', 'stopped', 'error'].includes(st.status) ? st.status : 'idle';
    $('intro').hidden = !!st.introSeen;
    await findTab();
    render();
    if (!(await send({ cmd: 'getState' }))) { S.status = 'idle'; render(); }
  })();
})();
