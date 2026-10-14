import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import os from 'node:os';
import {createExtractor, PROMPT_HASH} from '../src/extractor.mjs';
import {MODEL} from '../src/core/contract.mjs';

const root = new URL('../', import.meta.url);
const data = await readFile(new URL('fixtures/core-v1.json', root));
const dataset = JSON.parse(data);
const extract = createExtractor();
const identityResponse = await fetch('http://127.0.0.1:11434/api/tags', {signal: AbortSignal.timeout(3000)});
if (!identityResponse.ok) throw Error('Local Ollama is unavailable; run npm run doctor.');
const identity = (await identityResponse.json()).models.find(model => model.name === MODEL);
if (!identity) throw Error(`Missing local ${MODEL}; run npm run doctor.`);
// Exclude a one-token model warmup, matching the original local evaluation conditions.
const warm = await fetch('http://127.0.0.1:11434/api/chat', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({model: MODEL, stream: false, think: false, messages: [{role: 'user', content: '你好'}], options: {num_ctx: 4096, num_predict: 1, temperature: 0}}), signal: AbortSignal.timeout(120000)});
if (!warm.ok) throw Error('Model warmup failed.');
await warm.json();
const same = (a, b) => JSON.stringify(Object.fromEntries(Object.entries(a).sort())) === JSON.stringify(Object.fromEntries(Object.entries(b).sort()));
const records = [];
for (const c of dataset.cases) {
  const started = performance.now(); let result = null, error = null;
  try {result = await extract(c.text);} catch (e) {error = {name: e.name, message: e.message};}
  const record = {...c, actual: result?.patch || null, error, elapsedMs: performance.now() - started, exact: !!result && same(c.expected, result.patch)};
  records.push(record); console.log(`${c.id} ${record.exact ? 'MATCH' : error ? 'ERROR' : 'MISMATCH'} ${Math.round(record.elapsedMs)}ms`);
}
const times = records.map(r => r.elapsedMs).sort((a, b) => a - b);
const metrics = {cases: records.length, exact: records.filter(r => r.exact).length, p50Ms: times[Math.ceil(times.length * .5) - 1], p95Ms: times[Math.ceil(times.length * .95) - 1]};
const report = {timestamp: new Date().toISOString(), model: MODEL, identity, promptHash: PROMPT_HASH, datasetHash: createHash('sha256').update(data).digest('hex'), device: {cpu: os.cpus()[0].model, memory: os.totalmem()}, conditions: {warmupExcluded: true, timeoutMs: 15000, num_ctx: 4096, num_predict: 256, temperature: 0, concurrency: 1}, metrics, records};
const reports = new URL('reports/', root); await mkdir(reports, {recursive: true});
const path = new URL(`${report.timestamp.replace(/[:.]/g, '-')}-core-v1.json`, reports);
await writeFile(path, JSON.stringify(report, null, 2), {flag: 'wx'});
console.log('Report:', path.pathname); console.log(JSON.stringify(metrics));
if (metrics.exact !== metrics.cases) process.exitCode = 1;
