(function (root) {
  const parseDocIdFromBody = (typeof module !== 'undefined' && module.exports)
    ? require('../core/protocol.js').parseDocIdFromBody
    : (...a) => root.IGC.parseDocIdFromBody(...a);

  function bodyToString(body) {
    if (body == null) return null;
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const p = new URLSearchParams();
      for (const [k, v] of body) if (typeof v === 'string') p.append(k, v);
      return p.toString();
    }
    return String(body);
  }

  function installLearner(win, onDocId) {
    const check = text => { try { const id = text && parseDocIdFromBody(text); if (id) onDocId(id); } catch (e) { /* never break the page */ } };
    const urlOf = input => (typeof input === 'string' ? input : (input && input.url) || String(input || ''));

    const originalFetch = win.fetch;
    win.fetch = function (input, init) {
      try {
        if (urlOf(input).includes('/api/graphql')) {
          if (init && init.body != null) check(bodyToString(init.body));
          else if (input && typeof input.clone === 'function') input.clone().text().then(check).catch(() => {});
        }
      } catch (e) { /* ignore */ }
      return originalFetch.apply(this, arguments);
    };

    const XHR = win.XMLHttpRequest && win.XMLHttpRequest.prototype;
    let origOpen, origSend;
    if (XHR) {
      origOpen = XHR.open; origSend = XHR.send;
      XHR.open = function (method, url) { try { this.__igcUrl = String(url); } catch (e) {} return origOpen.apply(this, arguments); };
      XHR.send = function (body) { try { if (this.__igcUrl && this.__igcUrl.includes('/api/graphql')) check(bodyToString(body)); } catch (e) {} return origSend.apply(this, arguments); };
    }

    return function uninstall() {
      win.fetch = originalFetch;
      if (XHR) { XHR.open = origOpen; XHR.send = origSend; }
    };
  }

  const api = { installLearner };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
