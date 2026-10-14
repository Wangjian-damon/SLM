import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createExtractor} from './extractor.mjs';
import {MODEL} from './core/contract.mjs';

const assets = new Map([
  ['/', ['../public/index.html', 'text/html']], ['/app.mjs', ['../public/app.mjs', 'text/javascript']],
  ['/style.css', ['../public/style.css', 'text/css']], ['/contract.mjs', ['./core/contract.mjs', 'text/javascript']],
  ['/session.mjs', ['./core/session.mjs', 'text/javascript']], ['/engine.mjs', ['./core/engine.mjs', 'text/javascript']]
]);
export function createServer({extract = createExtractor(), fetchImpl = fetch} = {}) {
  let busy = false;
  const server = http.createServer(async (req, res) => {
    const send = (status, value) => {if (!res.destroyed) {res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'}); res.end(JSON.stringify(value));}};
    const origin = `http://127.0.0.1:${server.address().port}`;
    if (req.headers.host !== new URL(origin).host || req.headers.origin && req.headers.origin !== origin) return send(403, {message: '请从本机页面使用此服务。'});
    const url = new URL(req.url, origin);
    if (url.pathname === '/api/health' && req.method === 'GET') {
      try {
        const result = await fetchImpl('http://127.0.0.1:11434/api/tags', {signal: AbortSignal.timeout(3000)});
        if (!result.ok) throw Error('Ollama unavailable');
        const data = await result.json();
        return send(200, {ready: data.models?.some(m => m.name === MODEL) === true, model: MODEL});
      } catch {return send(200, {ready: false, model: MODEL});}
    }
    if (url.pathname === '/api/extract' && req.method === 'POST') {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(415, {message: '请求需要 JSON。'});
      if (busy) return send(429, {message: '模型正在处理另一条输入，请稍后再试。'});
      let length = 0; const chunks = [];
      try {
        for await (const chunk of req) {length += chunk.length; if (length > 10000) return send(413, {message: '输入过长。'}); chunks.push(chunk);}
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => k !== 'text') || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 2000) return send(400, {message: '请输入 1–2000 字的填写内容。'});
        if (busy) return send(429, {message: '模型正在处理另一条输入，请稍后再试。'});
        busy = true;
        const controller = new AbortController();
        res.on('close', () => {if (!res.writableEnded) controller.abort();});
        try {send(200, await extract(data.text, {signal: controller.signal}));}
        catch (e) {send(e.name === 'TimeoutError' ? 504 : 502, {message: e.name === 'TimeoutError' ? '本地模型响应超时，请重试。' : e.message || '提取失败，请重试。'});}
        finally {busy = false;}
      } catch {send(400, {message: '请求内容无效。'});}
      return;
    }
    if (req.method !== 'GET' || !assets.has(url.pathname)) return send(404, {message: '页面不存在。'});
    const [file, mime] = assets.get(url.pathname);
    try {const body = await readFile(new URL(file, import.meta.url)); res.writeHead(200, {'content-type': mime + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}); res.end(body);}
    catch {send(404, {message: '页面文件不存在。'});}
  });
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.SIMPLE_FILL_PORT || 8788);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('SIMPLE_FILL_PORT 无效。');
  createServer().listen(port, '127.0.0.1', () => console.log(`自然语言填写：http://127.0.0.1:${port}/`));
}
