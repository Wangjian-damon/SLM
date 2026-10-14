import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {FillSession} from '../src/core/session.mjs';
import {MODEL, validatePatch} from '../src/core/contract.mjs';
import {createExtractor, PROMPT_HASH} from '../src/extractor.mjs';
import {createServer} from '../src/server.mjs';

test('preview does not write; confirmation merges only extracted fields once', () => {
  const s = new FillSession(); s.edit('company', '原单位'); s.edit('employment', 'employee');
  const ticket = s.begin('月收入八千'); s.accept(ticket, {income: 8000});
  assert.deepEqual(s.draft, {employment: 'employee', company: '原单位', income: null});
  assert.deepEqual(s.confirm(), ['income']);
  assert.deepEqual(s.draft, {employment: 'employee', company: '原单位', income: 8000});
  assert.throws(() => s.confirm(), /失效/);
});
test('manual edit, changed input and newer requests invalidate stale results', () => {
  const s = new FillSession(), first = s.begin('旧输入'); s.edit('income', 9000);
  assert.equal(s.accept(first, {income: 8000}), false);
  const second = s.begin('第二句'); s.accept(second, {company: '公司'}); s.invalidate();
  assert.throws(() => s.confirm(), /失效/);
  const third = s.begin('第三句'), fourth = s.begin('第四句');
  assert.equal(s.accept(third, {income: 100}), false);
  assert.equal(s.accept(fourth, {income: 12000}), true);
  assert.equal(s.draft.income, 9000);
});
test('fields can be filled independently and reset discards outstanding proposals', () => {
  const s = new FillSession(); s.accept(s.begin('只填收入'), {income: 1500}); s.confirm();
  assert.equal(s.draft.income, 1500); assert.equal(s.draft.employment, '');
  assert.throws(() => s.edit('income', -1), /非负/); assert.equal(s.draft.income, 1500);
  const ticket = s.begin('新输入'); s.reset(); assert.equal(s.accept(ticket, {income: 8000}), false);
  assert.deepEqual(s.draft, {employment: '', company: '', income: null});
});
test('invalid model output is rejected as a whole without changing the form', () => {
  const s = new FillSession(); s.edit('income', 6000); const ticket = s.begin('输入');
  assert.throws(() => s.accept(ticket, {company: '新单位', income: '8000'}));
  assert.deepEqual(s.draft, {employment: '', company: '', income: 6000});
  for (const patch of [null, [], {unexpected: 1}, {employment: ['employee']}, {employment: 'other'}, {income: -1}, {income: Infinity}, {company: ''}, {company: 'x'.repeat(121)}]) assert.throws(() => validatePatch(patch));
});
test('all core dataset expected patches fit the UI contract', async () => {
  const data = JSON.parse(await readFile(new URL('../fixtures/core-v1.json', import.meta.url)));
  for (const c of data.cases) assert.deepEqual(validatePatch(c.expected), c.expected);
});
test('extractor preserves the evaluated prompt, model and JSON inference settings', async () => {
  const baseline = JSON.parse(await readFile(new URL('../fixtures/baseline-v1.json', import.meta.url)));
  assert.equal(PROMPT_HASH, baseline.promptHash);
  let request;
  const extract = createExtractor({fetchImpl: async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat'); request = JSON.parse(options.body);
    return Response.json({done: true, done_reason: 'stop', message: {content: '{"income":8000}'}});
  }});
  assert.deepEqual((await extract('月收入八千')).patch, {income: 8000});
  assert.equal(request.model, MODEL); assert.equal(request.format, 'json'); assert.equal(request.think, false);
  assert.deepEqual(request.options, {temperature: 0, num_ctx: 4096, num_predict: 256});
  assert.equal(request.messages[1].content, '月收入八千');
});
test('extractor rejects invalid JSON, incomplete or wrongly typed outputs', async () => {
  for (const data of [{done: true, message: {content: 'bad'}}, {done: true, message: {content: '{"income":"8000"}'}}, {done: true, done_reason: 'length', message: {content: '{}'}}, {done: false, message: {content: '{}'}}]) {
    const extract = createExtractor({fetchImpl: async () => Response.json(data)});
    await assert.rejects(extract('月收入八千'));
  }
});
test('local HTTP flow serves the app, rejects foreign origins and accepts extraction', async t => {
  let calls = 0;
  const server = createServer({extract: async text => {calls++; assert.equal(text, '收入八千'); return {patch: {income: 8000}};}});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => {server.closeAllConnections(); server.close();});
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, origin = base) => fetch(base + '/api/extract', {method: 'POST', headers: {'content-type': 'application/json', origin}, body: JSON.stringify(body)});
  assert.equal((await fetch(base)).status, 200); assert.equal((await fetch(base + '/engine.mjs')).status, 200);
  assert.equal((await post({text: '收入八千'}, 'http://external.test')).status, 403);
  assert.equal((await post({text: '输入', model: 'other'})).status, 400);
  assert.equal((await post({text: ''})).status, 400);
  const response = await post({text: '收入八千'}); assert.equal(response.status, 200); assert.deepEqual((await response.json()).patch, {income: 8000}); assert.equal(calls, 1);
});
test('one local inference at a time; failure releases the slot for retry', async t => {
  let release, started;
  const entered = new Promise(resolve => {started = resolve;}); let calls = 0;
  const server = createServer({extract: async () => {calls++; if (calls === 1) {started(); await new Promise(resolve => {release = resolve;}); throw Error('暂时不可用');} return {patch: {income: 9000}};}});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => {server.closeAllConnections(); server.close();});
  const url = `http://127.0.0.1:${server.address().port}/api/extract`;
  const post = () => fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: '{"text":"收入9000"}'});
  const first = post(); await entered;
  assert.equal((await post()).status, 429); release(); assert.equal((await first).status, 502);
  assert.equal((await post()).status, 200);
});
