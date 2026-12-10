const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/core/protocol.js');

test('constants match the verified POC values', () => {
  assert.strictEqual(P.DEFAULT_DOC_ID, '27789106940691111');
  assert.strictEqual(P.APP_ID, '936619743392459');
  assert.strictEqual(P.ASBD_ID, '129477');
  assert.strictEqual(P.FRIENDLY_NAME, 'usePolarisUnfollowMutation');
});
test('jazoest is 2 + sum of char codes', () => {
  assert.strictEqual(P.jazoest('abc'), '2294');
});
test('stripGuard removes the for(;;); prefix', () => {
  assert.strictEqual(P.stripGuard('for (;;);{"a":1}'), '{"a":1}');
  assert.strictEqual(P.stripGuard('{"a":1}'), '{"a":1}');
});
test('classify 429 -> throttled (recoverable)', () => {
  assert.strictEqual(P.classifyUnfollowResponse(429, '{}').outcome, 'throttled');
});
test('classify "try again later" / rate limit text -> throttled', () => {
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"message":"Please try again later"}').outcome, 'throttled');
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"error":"rate limit"}').outcome, 'throttled');
});
test('hard block markers win over throttle markers, even on a 429', () => {
  assert.strictEqual(P.classifyUnfollowResponse(429, '{"message":"feedback_required"}').outcome, 'blocked');
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"error":"action_blocked","message":"try again later"}').outcome, 'blocked');
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"checkpoint_url":"x"}').outcome, 'blocked');
});
test('classify feedback_required body -> blocked', () => {
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"error":"feedback_required"}').outcome, 'blocked');
});
test('classify HTML with 200 -> failed (never ok)', () => {
  assert.strictEqual(P.classifyUnfollowResponse(200, '<!DOCTYPE html><html></html>').outcome, 'failed');
});
test('classify ok json -> ok, with or without guard', () => {
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"data":{"x":1}}').outcome, 'ok');
  assert.strictEqual(P.classifyUnfollowResponse(200, 'for (;;);{"data":{"x":1}}').outcome, 'ok');
});
test('classify errors array -> failed', () => {
  assert.strictEqual(P.classifyUnfollowResponse(200, '{"errors":[{"message":"x"}],"data":null}').outcome, 'failed');
});
test('classify non-OK status -> failed', () => {
  assert.strictEqual(P.classifyUnfollowResponse(500, '{"data":{}}').outcome, 'failed');
});
test('buildUnfollowBody has the mutation fields; rev only when given', () => {
  const b = P.buildUnfollowBody({ me: '11', dtsg: 'abc', lsd: 'L', id: '42', docId: '999' });
  assert.strictEqual(b.get('doc_id'), '999');
  assert.strictEqual(b.get('fb_api_req_friendly_name'), 'usePolarisUnfollowMutation');
  assert.strictEqual(b.get('av'), '11');
  assert.strictEqual(b.get('jazoest'), '2294');
  assert.strictEqual(JSON.parse(b.get('variables')).target_user_id, '42');
  assert.strictEqual(b.has('__rev'), false);
  const b2 = P.buildUnfollowBody({ me: '11', dtsg: 'abc', lsd: 'L', rev: '123', id: '42', docId: '999' });
  assert.strictEqual(b2.get('__rev'), '123');
  assert.strictEqual(b2.get('__spin_r'), '123');
});
test('parseDocIdFromBody returns id only for the unfollow mutation', () => {
  const ok = P.buildUnfollowBody({ me: '1', dtsg: 'a', lsd: 'l', id: '2', docId: '555' }).toString();
  assert.strictEqual(P.parseDocIdFromBody(ok), '555');
  assert.strictEqual(P.parseDocIdFromBody('fb_api_req_friendly_name=other&doc_id=1'), null);
});
