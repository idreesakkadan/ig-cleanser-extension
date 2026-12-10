(function (root) {
  const PACES = {
    careful: { id: 'careful', label: 'Careful', min: 30, max: 70, avg: 50, note: 'Slowest and lowest risk. About 70 accounts an hour.' },
    balanced: { id: 'balanced', label: 'Balanced', min: 20, max: 45, avg: 32.5, note: 'Recommended. About 110 an hour, and it slows itself down if Instagram pushes back.' },
    fast: { id: 'fast', label: 'Fast', min: 20, max: 30, avg: 25, note: 'Higher risk of a temporary Action Blocked message. Use it for short runs only.' },
  };
  const pace = id => PACES[id] || PACES.balanced;

  function filterAccounts(accounts, o) {
    const q = String(o.search || '').trim().toLowerCase();
    return accounts.filter(a => {
      if (o.filter === 'nb' && a.followsBack !== false) return false;
      if (o.filter === 'pr' && !a.isPrivate) return false;
      if (o.filter === 'sel' && !o.sel.has(a.id)) return false;
      return !q || a.username.toLowerCase().includes(q) || String(a.fullName || '').toLowerCase().includes(q);
    });
  }
  function estimateMinutes(count, paceId) {
    if (!count) return 0;
    return Math.max(1, Math.ceil(count * pace(paceId).avg / 60));
  }
  function paceSettings(paceId, dailyCap) {
    const p = pace(paceId);
    return { minDelaySec: p.min, maxDelaySec: p.max, dailyCap };
  }
  function formatEta(seconds) {
    if (seconds < 30) return 'less than a minute';
    const m = Math.max(1, Math.round(seconds / 60));
    return m < 60 ? `about ${m} min` : `about ${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
  }
  const RULES = [
    [/not logged in/i, "You're not logged in to Instagram in this tab. Log in at instagram.com, reload the page, and try again."],
    [/session tokens/i, "Instagram's page didn't give us what we need. Reload instagram.com and try again."],
    [/still follow this account|request id may be stale/i, 'Instagram said OK but the account is still followed. Its internal request id may be out of date. Open Advanced, turn on Learn, then unfollow one account by hand.'],
    [/kept rate-limiting/i, 'Instagram kept slowing us down, so the run stopped. Wait 24 to 48 hours before trying again.'],
    [/daily cap/i, "You reached today's limit. Come back tomorrow and press Start to continue."],
    [/blocked by instagram|feedback_required|action_blocked|checkpoint/i, 'Instagram blocked this action. Stop for 24 to 48 hours, then try again.'],
    [/page limit/i, 'Your list is too large to read in one go, so nothing was changed.'],
    [/HTTP 429|rate-limit/i, 'Instagram is limiting requests. Wait a few minutes and try again.'],
  ];
  function plainMessage(raw) {
    const s = String(raw || '');
    for (const [re, text] of RULES) if (re.test(s)) return text;
    return s;
  }
  function csvField(v) { const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function historyToCsv(history) {
    return 'username,time,status\n' + history.map(h => [h.username, new Date(h.ts).toISOString(), h.undone ? 'followed again' : 'unfollowed'].map(csvField).join(',') + '\n').join('');
  }

  const api = { PACES, pace, filterAccounts, estimateMinutes, paceSettings, formatEta, plainMessage, historyToCsv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
