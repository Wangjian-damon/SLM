import {FillSession} from './session.mjs';
import {FIELDS, LABELS, validatePatch, displayValue} from './contract.mjs';

const $ = id => document.getElementById(id), session = new FillSession();
let ready = false, controller = null, timer = null;
const changed = new Set();
function status(message, kind = '') {$('status').textContent = message; $('status').className = 'status ' + kind;}
function render() {
  const draft = session.draft;
  for (const field of FIELDS) {
    const value = draft[field] ?? '';
    if (document.activeElement !== $(field)) $(field).value = value;
    $(field + '-field').classList.toggle('updated', changed.has(field));
  }
  $('filled-count').textContent = `${FIELDS.filter(f => draft[f] !== '' && draft[f] !== null).length} / 3`;
  $('extract').disabled = !ready || !!controller || !$('source').value.trim();
  $('cancel').hidden = !controller;
  const proposal = session.preview;
  $('preview').hidden = !proposal; $('empty-preview').hidden = !!proposal;
  $('changes').replaceChildren();
  if (proposal) {
    const keys = FIELDS.filter(f => Object.hasOwn(proposal.patch, f));
    const count = keys.filter(f => proposal.patch[f] !== draft[f]).length;
    $('preview-count').textContent = `${count} 项变化`;
    for (const field of keys) {
      const row = document.createElement('div'); row.className = 'change';
      const label = document.createElement('dt'); label.textContent = LABELS[field];
      const value = document.createElement('dd'), before = document.createElement('span'), after = document.createElement('span');
      before.className = 'old-value'; before.textContent = `原值：${displayValue(field, draft[field])}`;
      after.className = 'new-value'; after.textContent = displayValue(field, proposal.patch[field]);
      value.append(before, after); row.append(label, value); $('changes').append(row);
    }
    $('confirm').disabled = count === 0;
    $('preview-title').textContent = count ? '待确认的字段' : '字段与当前表单一致';
  }
}
function invalidate(message) {
  controller?.abort(); controller = null; clearInterval(timer); timer = null;
  session.invalidate(); $('elapsed').textContent = '';
  if (message) status(message);
  render();
}
async function checkHealth() {
  $('connection-text').textContent = '正在检查本地模型'; $('retry').hidden = true;
  try {const response = await fetch('/api/health', {signal: AbortSignal.timeout(5000)}); const data = await response.json(); ready = response.ok && data.ready === true;} catch {ready = false;}
  $('connection-text').textContent = ready ? '本地模型可用' : '本地模型未就绪';
  $('connection-dot').className = 'dot ' + (ready ? 'ready' : 'error'); $('retry').hidden = ready;
  if (!ready) status('请启动 Ollama 并安装 Qwen3.5-4B，然后点击重新检查。', 'error');
  else if (!controller && !session.preview) status('填写内容后，点击提取。');
  render();
}
$('source').addEventListener('input', () => invalidate('内容已更新，点击提取。'));
document.querySelectorAll('[data-example]').forEach(button => button.addEventListener('click', () => {
  $('source').value = button.dataset.example; invalidate('示例已放入输入框，点击提取。'); $('source').focus();
}));
$('extract').addEventListener('click', async () => {
  if (!ready || controller || !$('source').value.trim()) return;
  const ticket = session.begin($('source').value), requestController = new AbortController();
  controller = requestController; status('正在提取，表单暂不改变。'); render();
  const started = performance.now(); $('elapsed').textContent = '0.0 秒';
  timer = setInterval(() => {$('elapsed').textContent = `${((performance.now() - started) / 1000).toFixed(1)} 秒`;}, 100);
  try {
    const response = await fetch('/api/extract', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({text: ticket.text}), signal: AbortSignal.any([requestController.signal, AbortSignal.timeout(18000)])});
    const data = await response.json();
    if (controller !== requestController) return;
    if (!response.ok) throw Error(data.message || '提取失败，请重试。');
    const patch = validatePatch(data.patch);
    if (session.accept(ticket, patch)) {
      if (Object.keys(patch).length) status('提取完成。请核对下方字段，再确认录入。', 'success');
      else {session.invalidate(); status('没有识别到待填字段，请换个说法或直接手动填写。');}
    }
  } catch (e) {
    if (controller === requestController) {session.invalidate(); status(e.name === 'TimeoutError' ? '等待超时，请重试。' : e.message || '连接失败，请重试。', 'error');}
  } finally {
    if (controller === requestController) {controller = null; clearInterval(timer); timer = null; $('elapsed').textContent = `${((performance.now() - started) / 1000).toFixed(1)} 秒`; render();}
  }
});
$('cancel').addEventListener('click', () => invalidate('已取消，本次结果不会录入。'));
$('discard').addEventListener('click', () => invalidate('已放弃本次结果，表单保持原样。'));
$('confirm').addEventListener('click', () => {
  try {const fields = session.confirm(); changed.clear(); fields.forEach(f => changed.add(f)); $('form-status').textContent = `已录入 ${fields.length} 项，可继续修改`; status('已录入表单。可以继续说下一句，也可以手动调整。', 'success'); render();}
  catch (e) {invalidate(); status(e.message, 'error');}
});
for (const field of FIELDS) $(field).addEventListener('input', () => {
  const value = field === 'income' ? ($(field).value === '' ? null : Number($(field).value)) : $(field).value;
  invalidate();
  try {session.edit(field, value); changed.delete(field); status('表单已手动修改，需要时可重新提取。'); $('form-status').textContent = '已手动修改'; render();}
  catch (e) {$(field).value = session.draft[field] ?? ''; status(e.message, 'error');}
});
$('reset').addEventListener('click', () => {invalidate(); session.reset(); changed.clear(); $('form-status').textContent = '等待填写'; status('表单已清空，可以重新填写。'); render();});
$('form').addEventListener('submit', event => event.preventDefault());
$('retry').addEventListener('click', checkHealth);
render(); checkHealth();
