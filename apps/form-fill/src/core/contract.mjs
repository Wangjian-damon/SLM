export const MODEL = 'qwen3.5:4b-q4_K_M';
export const FIELDS = ['employment', 'company', 'income'];
export const LABELS = {employment: '就业状态', company: '单位名称', income: '月收入'};
export const EMPLOYMENT = {employee: '企业职员', freelance: '自由职业', unemployed: '暂无工作'};
export function validatePatch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('模型结果不是字段对象，请重新提取。');
  for (const [field, item] of Object.entries(value)) {
    if (!FIELDS.includes(field)) throw Error('模型返回了未知字段，请重新提取。');
    if (field === 'employment' && (typeof item !== 'string' || !Object.hasOwn(EMPLOYMENT, item))) throw Error('就业状态无效，请重新提取或手动选择。');
    if (field === 'company' && (typeof item !== 'string' || !item.trim() || item.length > 120)) throw Error('单位名称无效，请手动填写。');
    if (field === 'income' && (typeof item !== 'number' || !Number.isFinite(item) || item < 0)) throw Error('收入必须是非负数字，请重新提取或手动填写。');
  }
  return structuredClone(value);
}
export function displayValue(field, value) {
  if (value === null || value === undefined || value === '') return '未填写';
  return field === 'employment' ? EMPLOYMENT[value] : field === 'income' ? `${value.toLocaleString('zh-CN')} 元` : value;
}
