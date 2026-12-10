(function () {
  const KEYS = ['done', 'counter', 'docId', 'log', 'status'];
  const PERSIST_KEYS = ['done', 'counter', 'docId'];
  const LOG_CAP = 1000;
  let chain = Promise.resolve();
  const enqueue = fn => (chain = chain.then(fn).catch(() => {}));
  const post = cmd => window.postMessage({ source: 'igc-cmd', cmd }, '*');

  async function hydrate() {
    const st = await chrome.storage.local.get(KEYS);
    post({ cmd: 'hydrate', state: { done: st.done || [], counter: st.counter || null, docId: st.docId || null } });
  }
  hydrate();

  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== 'igc-evt') return;
    const evt = e.data.evt;
    if (evt.type === 'ready') hydrate();
    if (evt.type === 'persist' && PERSIST_KEYS.includes(evt.key)) enqueue(() => chrome.storage.local.set({ [evt.key]: evt.value }));
    if (evt.type === 'state') enqueue(() => chrome.storage.local.set({ status: evt.status }));
    if (evt.type === 'unfollowed') enqueue(async () => {
      const { history = [] } = await chrome.storage.local.get('history');
      history.push({ id: evt.id, username: evt.username, ts: evt.ts, undone: false });
      await chrome.storage.local.set({ history: history.slice(-5000) });
    });
    if (evt.type === 'refollowed' && evt.ok) enqueue(async () => {
      const { history = [] } = await chrome.storage.local.get('history');
      for (let i = history.length - 1; i >= 0; i--) if (history[i].id === evt.id && !history[i].undone) { history[i].undone = true; break; }
      await chrome.storage.local.set({ history });
    });
    if (evt.type === 'log') enqueue(async () => {
      const { log = [] } = await chrome.storage.local.get('log');
      log.push({ level: evt.level, msg: evt.msg, ts: evt.ts });
      await chrome.storage.local.set({ log: log.slice(-LOG_CAP) });
    });
    try { chrome.runtime.sendMessage({ type: 'igc-evt', evt }).catch(() => {}); } catch (err) {}
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'igc-cmd') {
      if (msg.cmd && msg.cmd.cmd === 'start') hydrate().then(() => post(msg.cmd)); else post(msg.cmd);
      sendResponse({ ok: true }); return false;
    }
    if (msg && msg.type === 'panel-hello') { chrome.storage.local.get(KEYS).then(sendResponse); return true; }
    return false;
  });
})();
