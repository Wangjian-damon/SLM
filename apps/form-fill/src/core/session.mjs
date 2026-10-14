import {FormRuntime, compile} from './engine.mjs';
import {FIELDS, validatePatch} from './contract.mjs';

// This simple form keeps all three fields editable independently. No lending threshold.
const {plan} = compile({version: 1, id: 'simple-fill', label: '自然语言填写', fields: {
  company: {activeWhen: null, required: false},
  income: {activeWhen: null, required: false, min: 0}
}});
export class FillSession {
  constructor() {this.runtime = new FormRuntime(plan); this.sequence = 0; this.ticket = null; this.preview = null;}
  get draft() {return structuredClone(this.runtime.draft);}
  invalidate() {this.sequence++; this.ticket = null; this.preview = null;}
  begin(text) {this.invalidate(); this.ticket = Object.freeze({id: this.sequence, revision: this.runtime.revision, text}); return this.ticket;}
  accept(ticket, patch) {
    if (ticket !== this.ticket || ticket.revision !== this.runtime.revision) return false;
    this.preview = {ticket, patch: validatePatch(patch)};
    return true;
  }
  edit(field, value) {
    if (field === 'income' && value !== null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) throw Error('月收入需要填写非负数字。');
    if (!this.runtime.set(field, value)) throw Error('输入值无效。');
    this.invalidate();
  }
  confirm() {
    const proposal = this.preview;
    if (!proposal || proposal.ticket !== this.ticket || proposal.ticket.revision !== this.runtime.revision) throw Error('预览已失效，请重新提取。');
    const patch = validatePatch(proposal.patch), changed = FIELDS.filter(f => Object.hasOwn(patch, f) && patch[f] !== this.runtime.draft[f]);
    const next = new FormRuntime(plan);
    next.draft = this.draft; next.recompute(); next.revision = this.runtime.revision;
    for (const field of FIELDS) if (Object.hasOwn(patch, field) && !next.set(field, patch[field])) throw Error('字段校验未通过，表单未改变。');
    this.runtime.dispose(); this.runtime = next; this.invalidate();
    return changed;
  }
  reset() {this.runtime.dispose(); this.runtime = new FormRuntime(plan); this.invalidate();}
}
