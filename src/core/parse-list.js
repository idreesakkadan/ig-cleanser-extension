(function (root) {
  const USERNAME_RE = /^[a-z0-9._]{1,30}$/;
  const ID_RE = /^\d{5,}$/;
  const HEADER_NAMES = ['username', 'id', 'user_id', 'pk'];

  function splitFields(line) {
    const out = []; let cur = ''; let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  }

  function normalize(token) {
    let t = token.trim().replace(/^["']+|["']+$/g, '').trim();
    const m = t.match(/instagram\.com\/([^\/?#\s]+)/i);
    if (m) t = m[1];
    return t.replace(/^@+/, '').toLowerCase();
  }

  function parseList(text) {
    const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
    const result = { usernames: [], ids: [], invalid: [] };
    if (!lines.length) return result;
    let col = 0; let start = 0;
    const first = splitFields(lines[0]).map(f => f.toLowerCase());
    const hi = first.findIndex(f => HEADER_NAMES.includes(f));
    if (hi >= 0) { col = hi; start = 1; }
    const seen = new Set();
    for (const line of lines.slice(start)) {
      const raw = splitFields(line)[col];
      if (raw === undefined) continue;
      const t = normalize(raw);
      if (!t || seen.has(t)) continue;
      seen.add(t);
      if (ID_RE.test(t)) result.ids.push(t);
      else if (USERNAME_RE.test(t)) result.usernames.push(t);
      else result.invalid.push(raw.trim());
    }
    return result;
  }

  const api = { parseList };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
