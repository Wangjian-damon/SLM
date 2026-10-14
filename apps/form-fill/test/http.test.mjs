import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server.mjs';
import {createExtractor} from '../src/extractor.mjs';
import {MODEL} from '../src/core/contract.mjs';

async function serve(t, options) {
  const server = createServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {server.closeAllConnections(); server.close();});
  const base = `http://127.0.0.1:${server.address().port}`;
  return {base, post: (data, signal) => fetch(base + '/api/extract', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(data), signal})};
}
test('every browser module is served from this package; internal files stay private', async t => {
  const {base} = await serve(t, {});
  for (const path of ['/', '/app.mjs', '/style.css', '/contract.mjs', '/session.mjs', '/engine.mjs']) {
    const response = await fetch(base + path); assert.equal(response.status, 200, path);
    assert.ok((await response.text()).length > 0);
  }
  for (const path of ['/prompt.txt', '/src/extractor.mjs', '/.env', '/package.json', '/other']) assert.equal((await fetch(base + path)).status, 404, path);
});
test('readiness distinguishes available, missing and unavailable local model', async t => {
  let mode = 'ready';
  const {base} = await serve(t, {fetchImpl: async () => {
    if (mode === 'down') throw Error('offline');
    return Response.json({models: mode === 'ready' ? [{name: MODEL}] : []});
  }});
  assert.equal((await (await fetch(base + '/api/health')).json()).ready, true);
  mode = 'missing'; assert.equal((await (await fetch(base + '/api/health')).json()).ready, false);
  mode = 'down'; assert.equal((await (await fetch(base + '/api/health')).json()).ready, false);
});
test('invalid requests are rejected before invoking the model', async t => {
  let called = false;
  const {base, post} = await serve(t, {extract: async () => {called = true; return {};}});
  for (const body of [{text: 'x'.repeat(2001)}, [], null, {text: 123}, {text: 'hello', model: 'other'}]) assert.equal((await post(body)).status, 400);
  assert.equal((await fetch(base + '/api/extract', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{'})).status, 400);
  assert.equal((await fetch(base + '/api/extract', {method: 'POST', body: 'hello'})).status, 415);
  assert.equal(called, false);
});
test('client cancellation reaches the model and releases the inference slot', async t => {
  let entered, aborted, count = 0;
  const started = new Promise(resolve => {entered = resolve;});
  const stopped = new Promise(resolve => {aborted = resolve;});
  const {post} = await serve(t, {extract: async (text, {signal}) => {
    count++;
    if (count > 1) return {patch: {income: 9000}};
    entered();
    await new Promise((resolve, reject) => signal.addEventListener('abort', () => {aborted(); reject(signal.reason);}, {once: true}));
  }});
  const controller = new AbortController(), response = post({text: 'first'}, controller.signal);
  await started; controller.abort(); await assert.rejects(response); await stopped;
  await new Promise(resolve => setImmediate(resolve));
  const retried = await post({text: 'second'}); assert.equal(retried.status, 200);
  assert.deepEqual((await retried.json()).patch, {income: 9000});
});
test('model timeout is reported as 504 and leaves the server usable', async t => {
  let slow = true;
  const extract = createExtractor({timeoutMs: 10, fetchImpl: async (url, {signal}) => {
    if (!slow) return Response.json({done: true, message: {content: '{"income":8000}'}});
    return new Promise((resolve, reject) => {
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener('abort', () => reject(signal.reason), {once: true});
    });
  }});
  const {post} = await serve(t, {extract});
  const first = await post({text: '收入8000'}); assert.equal(first.status, 504);
  assert.match((await first.json()).message, /超时/);
  slow = false; assert.equal((await post({text: '收入8000'})).status, 200);
});
