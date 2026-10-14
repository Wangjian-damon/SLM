import {readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// Explicit discovery keeps helper modules out of test counts and works on Windows too.
const directory = new URL('../test/', import.meta.url);
const files = (await readdir(directory)).filter(name => name.endsWith('.test.mjs')).sort();
if (!files.length) throw Error('No test files found.');
const result = spawnSync(process.execPath, ['--test', ...files.map(name => fileURLToPath(new URL(name, directory)))], {stdio: 'inherit'});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
