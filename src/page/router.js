(function (root) {
  async function handleCommand(ctx, msg) {
    if (!msg || typeof msg.cmd !== 'string') return;
    switch (msg.cmd) {
      case 'dryRun': return void (await ctx.engine.dryRun(msg.list));
      case 'loadAccounts': return void (await ctx.engine.loadAccounts());
      case 'refollow': return void (await ctx.engine.refollow(msg.target));
      case 'start': return void (await ctx.engine.start(msg.list, msg.settings));
      case 'pause': return void ctx.engine.pause();
      case 'resume': return void ctx.engine.resume();
      case 'stop': return void ctx.engine.stop();
      case 'getState': return void ctx.engine.emitState();
      case 'hydrate': return void ctx.engine.hydrate(msg.state);
      case 'learnOn': return void ctx.learner.on();
      case 'learnOff': return void ctx.learner.off();
      default: return;
    }
  }
  const api = { handleCommand };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IGC = Object.assign(root.IGC || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
