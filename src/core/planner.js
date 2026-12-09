(function (root) {
  function matchTargets(following, list) {
    const byId = new Map(); const byName = new Map();
    for (const f of following) { byId.set(String(f.id), f); byName.set(String(f.username).toLowerCase(), f); }
    const matched = new Map(); const notFollowing = [];
    for (const id of list.ids || []) { const f = byId.get(String(id)); if (f) matched.set(String(f.id), f); else notFollowing.push(id); }
    for (const u of list.usernames || []) { const f = byName.get(u.toLowerCase()); if (f) matched.set(String(f.id), f); else notFollowing.push(u); }
    return { matched: [...matched.values()].map(f => ({ id: String(f.id), username: f.username })), notFollowing };
  }
  function nextDelayMs(rng, minMs, maxMs) { return Math.floor(minMs + rng() * (maxMs - minMs)); }
  function localDayKey(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function bumpCounter(c, now) {
    const day = localDayKey(now);
    return c && c.day === day ? { day, count: c.count + 1 } : { day, count: 1 };
  }
  function remainingToday(c, cap, now) {
    const used = c && c.day === localDayKey(now) ? c.count : 0;
    return Math.max(0, cap - used);
  }
  function clampSettings(s) {
    s = s || {};
    const minDelaySec = Math.max(20, Number(s.minDelaySec) || 30);
    const maxDelaySec = Math.max(minDelaySec + 5, Number(s.maxDelaySec) || 70);
    const dailyCap = Math.min(150, Math.max(1, Math.floor(Number(s.dailyCap)) || 100));
    return { minDelaySec, maxDelaySec, dailyCap };
  }
  const api = { matchTargets, nextDelayMs, localDayKey, bumpCounter, remainingToday, clampSettings };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
