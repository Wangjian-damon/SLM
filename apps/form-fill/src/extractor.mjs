import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {MODEL, validatePatch} from './core/contract.mjs';
const prompt = await readFile(new URL('./prompts/basic-v1.txt', import.meta.url), 'utf8');
export const PROMPT_HASH = createHash('sha256').update(prompt).digest('hex');
export function createExtractor({fetchImpl = fetch, timeoutMs = 15000} = {}) {
  return async function extract(text, {signal} = {}) {
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw Object.assign(Error('请输入 1–2000 字的填写内容。'), {status: 400});
    const started = performance.now();
    const response = await fetchImpl('http://127.0.0.1:11434/api/chat', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({model: MODEL, stream: false, think: false, keep_alive: '5m', format: 'json',
        options: {temperature: 0, num_ctx: 4096, num_predict: 256},
        messages: [{role: 'system', content: prompt}, {role: 'user', content: text}]}),
      signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])])
    });
    if (!response.ok) throw Error('本地模型调用失败，请检查 Ollama 和模型是否可用。');
    const data = await response.json();
    if (data.done !== true || data.done_reason === 'length' || typeof data.message?.content !== 'string') throw Error('模型输出未完成，请重新提取。');
    let patch;
    try {patch = JSON.parse(data.message.content);} catch {throw Error('模型没有返回有效 JSON，请重新提取。');}
    return {patch: validatePatch(patch), metadata: {model: MODEL, promptHash: PROMPT_HASH, elapsedMs: performance.now() - started}};
  };
}
