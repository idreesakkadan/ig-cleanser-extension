(function () {
  const IGC = globalThis.IGC;
  const emit = evt => window.postMessage({ source: 'igc-evt', evt }, '*');
  const log = (level, msg) => emit({ type: 'log', level, msg, ts: Date.now() });
  const engine = IGC.createEngine({
    fetch: async (url, opts = {}) => {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      try { return await window.fetch(url, { ...opts, signal: ctl.signal }); }
      catch (e) { throw new Error(e && e.name === 'AbortError' ? 'Instagram did not answer within 30 s' : (e && e.message) || String(e)); }
      finally { clearTimeout(t); }
    },
    getCookie: n => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]+)')) || [])[1],
    getPageHtml: () => document.documentElement.innerHTML,
    requireModule: n => window.require(n),
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    rng: Math.random,
    now: () => new Date(),
    emit,
  });
  let off = null;
  const learner = {
    on() { if (!off) { off = IGC.installLearner(window, id => engine.setDocId(id)); log('info', 'Learn mode ON: unfollow one account by hand to capture the current doc_id.'); } },
    off() { if (off) { off(); off = null; log('info', 'Learn mode OFF.'); } },
  };
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== 'igc-cmd') return;
    IGC.handleCommand({ engine, learner }, e.data.cmd).catch(err => log('error', 'Command failed: ' + (err && err.message || err)));
  });
  emit({ type: 'ready' });
})();
