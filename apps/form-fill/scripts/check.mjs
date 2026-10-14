import {readdir, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
let count = 0;
async function check(url) {
  for (const entry of await readdir(url, {withFileTypes: true})) {
    const file = new URL(entry.name + (entry.isDirectory() ? '/' : ''), url);
    if (entry.isDirectory()) await check(file);
    else if (entry.name.endsWith('.mjs')) {
      const result = spawnSync(process.execPath, ['--check', fileURLToPath(file)], {stdio: 'inherit'});
      if (result.status !== 0) process.exit(result.status || 1);
      count++;
    } else if (entry.name.endsWith('.json')) JSON.parse(await readFile(file, 'utf8'));
  }
}
for (const directory of ['src/', 'public/', 'test/', 'scripts/', 'fixtures/']) await check(new URL(directory, root));
const {PROMPT_HASH} = await import('../src/extractor.mjs');
const baseline = JSON.parse(await readFile(new URL('fixtures/baseline-v1.json', root)));
assert.equal(PROMPT_HASH, baseline.promptHash, 'The approved prompt changed: create and evaluate a new version before updating the baseline.');
console.log(`Syntax checked ${count} modules; JSON fixtures and approved prompt digest verified.`);
