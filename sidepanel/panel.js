(function () {
  const $ = id => document.getElementById(id);
  let tabId = null; let learning = false; let confirmTimer = null;

  async function findTab() {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    const ok = t && t.url && t.url.startsWith('https://www.instagram.com/');
    $('notice').hidden = !!ok;
    tabId = ok ? t.id : null;
    return tabId;
  }
  async function send(cmd) {
    if (!(await findTab())) return false;
    try { await chrome.tabs.sendMessage(tabId, { type: 'igc-cmd', cmd }); return true; }
    catch (e) { addLog('error', 'Could not reach the Instagram tab. Reload instagram.com and try again.'); return false; }
  }

  function getList() { return IGC.parseList($('list').value); }
  function updateCounts() {
    const l = getList();
    $('counts').textContent = `${l.usernames.length} usernames, ${l.ids.length} ids${l.invalid.length ? `, ${l.invalid.length} invalid` : ''}`;
    chrome.storage.local.set({ listText: $('list').value });
  }
  function settings() {
    const s = IGC.clampSettings({ minDelaySec: $('minDelay').value, maxDelaySec: $('maxDelay').value, dailyCap: $('cap').value });
    $('minDelay').value = s.minDelaySec; $('maxDelay').value = s.maxDelaySec; $('cap').value = s.dailyCap;
    chrome.storage.local.set({ settings: s });
    return s;
  }

  function addLog(level, msg, ts) {
    const d = document.createElement('div'); d.className = level;
    d.textContent = `${new Date(ts || Date.now()).toLocaleTimeString()}  ${msg}`;
    const box = $('log'); box.appendChild(d); box.scrollTop = box.scrollHeight;
  }
  function setStatus(s) { const b = $('status'); b.textContent = s; b.className = 'badge ' + s; $('pause').textContent = s === 'paused' ? 'Resume' : 'Pause'; }

  $('list').addEventListener('input', updateCounts);
  $('file').addEventListener('change', async e => { const f = e.target.files[0]; if (f) { $('list').value = await f.text(); updateCounts(); } });
  $('dry').addEventListener('click', () => send({ cmd: 'dryRun', list: getList() }));
  $('pause').addEventListener('click', () => send({ cmd: $('status').textContent === 'paused' ? 'resume' : 'pause' }));
  $('stop').addEventListener('click', () => send({ cmd: 'stop' }));
  $('learn').addEventListener('click', async () => {
    learning = !learning;
    if (await send({ cmd: learning ? 'learnOn' : 'learnOff' })) $('learn').textContent = 'Learn doc_id: ' + (learning ? 'ON' : 'off'); else learning = !learning;
  });
  $('start').addEventListener('click', async () => {
    const b = $('start'); const l = getList(); const n = l.usernames.length + l.ids.length;
    if (!n) { addLog('warn', 'The list is empty.'); return; }
    if (!b.classList.contains('confirm')) {
      b.classList.add('confirm'); b.textContent = `Confirm: unfollow up to ${n}?`;
      confirmTimer = setTimeout(() => { b.classList.remove('confirm'); b.textContent = 'Start'; }, 6000);
      return;
    }
    clearTimeout(confirmTimer); b.classList.remove('confirm'); b.textContent = 'Start';
    await send({ cmd: 'start', list: l, settings: settings() });
  });
  $('export').addEventListener('click', async () => {
    const { log = [] } = await chrome.storage.local.get('log');
    const text = log.map(x => `${new Date(x.ts).toISOString()} [${x.level}] ${x.msg}`).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'ig-cleanser-log.txt'; a.click();
  });
  ['minDelay', 'maxDelay', 'cap'].forEach(id => $(id).addEventListener('change', settings));

  chrome.runtime.onMessage.addListener(msg => {
    if (!msg || msg.type !== 'igc-evt') return;
    const e = msg.evt;
    if (e.type === 'log') addLog(e.level, e.msg, e.ts);
    if (e.type === 'state') setStatus(e.status);
    if (e.type === 'progress') $('progress').textContent = `${e.done} unfollowed so far, ${e.today} today`;
  });
  chrome.tabs.onActivated.addListener(findTab);

  (async function init() {
    const st = await chrome.storage.local.get(['listText', 'settings', 'log', 'status', 'counter', 'done']);
    if (st.listText) $('list').value = st.listText;
    if (st.settings) { $('minDelay').value = st.settings.minDelaySec; $('maxDelay').value = st.settings.maxDelaySec; $('cap').value = st.settings.dailyCap; }
    (st.log || []).slice(-200).forEach(x => addLog(x.level, x.msg, x.ts));
    setStatus(st.status || 'idle');
    if (st.counter) $('progress').textContent = `saved: ${(st.done || []).length} unfollowed so far, today ${st.counter.count}`;
    updateCounts(); await findTab();
    if (!(await send({ cmd: 'getState' }))) setStatus('idle');
  })();
})();
