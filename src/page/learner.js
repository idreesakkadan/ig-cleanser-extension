(function (root) {
  const parseDocIdFromBody = (typeof module !== 'undefined' && module.exports)
    ? require('../core/protocol.js').parseDocIdFromBody
    : (...a) => root.IGC.parseDocIdFromBody(...a);

  function installLearner(win, onDocId) {
    const original = win.fetch;
    win.fetch = function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url.includes('/api/graphql') && init && init.body != null) {
          const id = parseDocIdFromBody(String(init.body));
          if (id) onDocId(id);
        }
      } catch (e) { /* never break the page's own request */ }
      return original.apply(this, arguments);
    };
    return function uninstall() { win.fetch = original; };
  }

  const api = { installLearner };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
