(function (root) {
  const DEFAULT_DOC_ID = '27789106940691111';
  const APP_ID = '936619743392459';
  const ASBD_ID = '129477';
  const FRIENDLY_NAME = 'usePolarisUnfollowMutation';
  // Hard blocks: never retried. Throttles: recoverable by waiting and slowing down.
  const BLOCK_RE = /feedback_required|checkpoint|action_blocked/i;
  const THROTTLE_RE = /try again later|rate.?limit|please wait a few minutes|too many requests/i;

  function jazoest(dtsg) {
    let s = 0; for (const c of dtsg) s += c.charCodeAt(0);
    return '2' + s;
  }
  function stripGuard(text) { return String(text).replace(/^for \(;;\);/, ''); }

  function classifyUnfollowResponse(status, text) {
    const body = String(text);
    const head = body.slice(0, 2000);
    if (BLOCK_RE.test(head)) return { outcome: 'blocked', detail: `blocked by Instagram (status ${status})` };
    if (status === 429 || THROTTLE_RE.test(head)) return { outcome: 'throttled', detail: `rate-limited (status ${status})` };
    let data = null;
    try { data = JSON.parse(stripGuard(body)); } catch (e) {}
    if (status < 200 || status > 299) return { outcome: 'failed', detail: `HTTP ${status}` };
    if (!data) return { outcome: 'failed', detail: 'response was not JSON (Instagram returned its web page)' };
    if (data.errors || data.error || data.status === 'fail' || !data.data) return { outcome: 'failed', detail: 'GraphQL error: ' + body.slice(0, 200) };
    return { outcome: 'ok', detail: 'accepted' };
  }

  function buildUnfollowBody(p) {
    const b = new URLSearchParams({
      av: p.me, __d: 'www', __user: '0', __a: '1', __comet_req: '7',
      fb_dtsg: p.dtsg, jazoest: jazoest(p.dtsg), lsd: p.lsd,
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: FRIENDLY_NAME,
      variables: JSON.stringify({ target_user_id: String(p.id), container_module: 'profile', nav_chain: 'PolarisProfilePostsTabRoot:profilePage:1:via_cold_start' }),
      server_timestamps: 'true', doc_id: p.docId,
    });
    if (p.rev) { b.set('__rev', p.rev); b.set('__spin_r', p.rev); }
    return b;
  }

  function parseDocIdFromBody(body) {
    let params;
    try { params = new URLSearchParams(String(body)); } catch (e) { return null; }
    return params.get('fb_api_req_friendly_name') === FRIENDLY_NAME ? params.get('doc_id') : null;
  }

  const api = { DEFAULT_DOC_ID, APP_ID, ASBD_ID, FRIENDLY_NAME, jazoest, stripGuard, classifyUnfollowResponse, buildUnfollowBody, parseDocIdFromBody };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
