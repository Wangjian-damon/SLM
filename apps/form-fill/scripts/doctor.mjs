import {MODEL} from '../src/core/contract.mjs';
const major = Number(process.versions.node.split('.')[0]);
console.log(`Node.js ${process.versions.node}: ${major >= 22 ? 'OK' : 'requires Node.js 22+'}`);
if (major < 22) process.exitCode = 1;
try {
  const response = await fetch('http://127.0.0.1:11434/api/tags', {signal: AbortSignal.timeout(3000)});
  if (!response.ok) throw Error('Ollama response is not successful');
  const data = await response.json();
  console.log('Local Ollama: available');
  const installed = data.models?.some(model => model.name === MODEL);
  console.log(`${MODEL}: ${installed ? 'installed (first inference may load weights)' : 'missing'}`);
  if (!installed) {console.log(`Run: ollama pull ${MODEL}`); process.exitCode = 1;}
} catch {
  console.log('Local Ollama: unavailable. Start the Ollama app or run ollama serve.'); process.exitCode = 1;
}
