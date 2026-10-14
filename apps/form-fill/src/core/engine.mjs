// Framework-free domain core / 与界面框架无关的领域核心。No network, clock, or DOM.
export const clone = value => JSON.parse(JSON.stringify(value));
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const deepFreeze = value => {if(value && typeof value==='object'){Object.values(value).forEach(deepFreeze);Object.freeze(value)}return value};
export const CATALOG = deepFreeze({
 employment:{type:'enum',label:'就业状态',options:[{value:'employee',label:'企业职员'},{value:'freelance',label:'自由职业'},{value:'unemployed',label:'暂无工作'}],required:true,hiddenPolicy:'retain',activeWhen:null,plugin:null},
 company:{type:'string',label:'单位名称',required:false,hiddenPolicy:'retain',activeWhen:null,plugin:null},
 income:{type:'number',label:'月收入',required:false,min:0,hiddenPolicy:'retain',activeWhen:null,plugin:null}
});
export const PRODUCT = deepFreeze({company:{required:true,activeWhen:{field:'employment',op:'eq',value:'employee'}},income:{required:true,min:3000,activeWhen:{field:'employment',op:'in',value:['employee','freelance']}}});
export const TENANTS = deepFreeze({
 A:{version:1,id:'A',label:'机构 A · 保留草稿',fields:{income:{min:3000}}},
 B:{version:1,id:'B',label:'机构 B · 清空旧值',fields:{company:{hiddenPolicy:'clear'},income:{hiddenPolicy:'clear',min:5000}}},
 C:{version:1,id:'C',label:'机构 C · 公司搜索',fields:{company:{label:'单位名称（搜索选择）',plugin:'companySearch'},income:{min:4000}}}
});
const keys=Object.keys(CATALOG),allowed=['type','label','required','min','hiddenPolicy','activeWhen','plugin'];
export function compile(config){
 const diagnostics=[];const fail=(code,path,message)=>diagnostics.push({code,path,message});
 if(!plain(config))return {ok:false,diagnostics:[{code:'INVALID_CONFIG',path:'$',message:'配置必须是对象。'}]};
 for(const k of Object.keys(config))if(!['version','id','label','fields'].includes(k))fail('UNKNOWN_PROPERTY',k,'不支持的顶层配置项。');
 if(config.version!==1)fail('UNSUPPORTED_VERSION','version','只支持协议版本 1。');
 if(typeof config.id!=='string'||! /^[A-Za-z0-9_-]{1,30}$/.test(config.id))fail('INVALID_ID','id','机构标识需为 1–30 位字母、数字、下划线或连字符。');
 if(typeof config.label!=='string'||!config.label.trim()||config.label.length>70)fail('INVALID_LABEL','label','机构名称必须为 1–70 个字符。');
 if(!plain(config.fields))fail('INVALID_FIELDS','fields','字段覆盖必须是对象。');
 const fields=clone(CATALOG),sources={};for(const id of keys){sources[id]={};for(const prop of Object.keys(fields[id]))sources[id][prop]='catalog';for(const [prop,value] of Object.entries(PRODUCT[id]||{})){fields[id][prop]=clone(value);sources[id][prop]='product'}}
 if(plain(config.fields))for(const [id,patch] of Object.entries(config.fields)){
  if(!Object.hasOwn(CATALOG,id)){fail('UNKNOWN_FIELD',`fields.${id}`,'字段未在公共定义目录中声明。');continue}
  if(!plain(patch)){fail('INVALID_OVERRIDE',`fields.${id}`,'字段覆盖必须是对象。');continue}
  for(const [prop,value] of Object.entries(patch)){
   const path=`fields.${id}.${prop}`;if(!allowed.includes(prop)){fail('UNKNOWN_PROPERTY',path,'不支持此属性；不可注入任意脚本。');continue}
   if(prop==='type'&&value!==CATALOG[id].type){fail('TYPE_LOCKED',path,`公共类型 ${CATALOG[id].type} 不允许机构改写。`);continue}
   if(prop==='label'&&(typeof value!=='string'||!value.trim()||value.length>70)){fail('INVALID_LABEL',path,'标签必须为 1–70 个字符。');continue}
   if(prop==='required'&&(typeof value!=='boolean'||id==='employment'&&!value)){fail('PROTECTED_CONSTRAINT',path,'必填必须为布尔值；就业状态的必填约束不可放宽。');continue}
   if(prop==='activeWhen'&&id==='employment'&&value!==null){fail('PROTECTED_CONSTRAINT',path,'就业状态固定适用，不能由机构隐藏。');continue}
   if(prop==='min'&&(id!=='income'||typeof value!=='number'||!Number.isFinite(value)||value<0)){fail('PROTECTED_CONSTRAINT',path,'只有收入字段支持下限，且不得低于公共底线 0。');continue}
   if(prop==='hiddenPolicy'&&!['retain','clear'].includes(value)){fail('INVALID_POLICY',path,'隐藏策略仅支持 retain（保留）或 clear（清空）。');continue}
   if(prop==='plugin'&&!(value===null||id==='company'&&value==='companySearch')){fail('PLUGIN_CONTRACT',path,'仅单位字段支持 companySearch（模拟公司搜索）。');continue}
   fields[id][prop]=clone(value);sources[id][prop]='tenant';
  }
 }
 const deps={};for(const id of keys){deps[id]=[];const condition=fields[id].activeWhen;if(condition===null)continue;const path=`fields.${id}.activeWhen`;
  if(!plain(condition)||Object.keys(condition).some(k=>!['field','op','value'].includes(k))||!Object.hasOwn(condition,'value')||!['eq','in'].includes(condition.op)){fail('INVALID_CONDITION',path,'条件需包含 field、op（eq 或 in）、value。');continue}
  if(!keys.includes(condition.field)){fail('UNKNOWN_DEPENDENCY',`${path}.field`,'条件引用了不存在的字段。');continue}
  const ref=fields[condition.field];const values=condition.op==='in'?condition.value:[condition.value];
  if(!Array.isArray(values)||values.length===0||values.length>20){fail('INVALID_CONDITION',path,'in 条件需要 1–20 项的值数组。');continue}
  if(values.some(v=>ref.type==='enum'?!ref.options.some(o=>o.value===v):ref.type==='number'?typeof v!=='number'||!Number.isFinite(v):typeof v!=='string')){fail('CONDITION_TYPE',path,'条件值与被引用字段类型不兼容。');continue}
  deps[id].push(condition.field);
 }
 const order=[],visiting=new Set(),visited=new Set();let cycle=false;
 const visit=(id,path=[])=>{if(visiting.has(id)){if(!cycle)fail('DEPENDENCY_CYCLE',`fields.${id}.activeWhen`,`${[...path,id].join(' → ')} 构成依赖环。`);cycle=true;return}if(visited.has(id))return;visiting.add(id);for(const dep of deps[id])visit(dep,[...path,id]);visiting.delete(id);visited.add(id);order.push(id)};keys.forEach(id=>visit(id));
 if(diagnostics.length)return {ok:false,diagnostics};
 return {ok:true,plan:deepFreeze({version:1,tenant:{id:config.id,label:config.label},fields,sources,order,dependencies:deps}),diagnostics:[]};
}
const empty = value => value===null||value===undefined||typeof value==='string'&&!value.trim();
export class FormRuntime {
 constructor(plan,{instanceId='run-1',onChange=()=>{},onTrace=()=>{}}={}){this.plan=plan;this.instanceId=instanceId;this.onChange=onChange;this.onTrace=onTrace;this.live=true;this.revision=0;this.sequence=0;this.requestSequence=0;this.draft={employment:'',company:'',income:null};this.derived={};this.errors={};this.selection=null;this.suggestions=[];this.searchStatus='idle';this.pending={};this.trace=[];this.recompute();this.log('INSTANCE_CREATED','运行实例已建立',`${plan.tenant.label} · 全新草稿，不迁移旧机构状态`);}
 log(code,title,detail){const item={seq:++this.sequence,instanceId:this.instanceId,revision:this.revision,code,title,detail};this.trace.push(item);if(this.trace.length>200)this.trace.shift();this.onTrace(clone(item));}
 emit(){this.onChange(this.view())}
 condition(condition){if(!condition)return true;if(!this.derived[condition.field]?.active)return false;const v=this.draft[condition.field];return condition.op==='eq'?v===condition.value:condition.value.includes(v)}
 recompute(){for(const id of this.plan.order){const f=this.plan.fields[id],active=this.condition(f.activeWhen);this.derived[id]={active,visible:active,required:active&&f.required};if(!active&&f.hiddenPolicy==='clear'&&!empty(this.draft[id])){this.draft[id]=f.type==='number'?null:'';if(id==='company')this.selection=null;this.log('VALUE_CLEARED','清空不适用字段',`${id} · hiddenPolicy（隐藏策略）来自 ${this.plan.sources[id].hiddenPolicy}`)}}this.validate()}
 validate(){const errors={};for(const id of this.plan.order){if(!this.derived[id].active)continue;const f=this.plan.fields[id],v=this.draft[id];if(empty(v)){if(f.required)errors[id]=`${f.label}不能为空`;continue}if(f.type==='enum'&&!f.options.some(o=>o.value===v))errors[id]='请选择有效选项';if(f.type==='number'&&(typeof v!=='number'||!Number.isFinite(v)))errors[id]='请输入有效数字';else if(f.type==='number'&&v<f.min)errors[id]=`月收入不能低于 ${f.min.toLocaleString('en-US')} 元`;if(id==='company'&&f.plugin==='companySearch'&&(!this.selection||this.selection.name!==v))errors[id]='请搜索并选择一家模拟公司';}this.errors=errors;}
 invalidate(reason){for(const task of Object.values(this.pending)){this.log('TASK_INVALIDATED','异步任务失效',`${task.id} · ${reason}`)}this.pending={};this.suggestions=[];this.searchStatus='idle';}
 set(field,value){if(!this.live){this.log('EVENT_REJECTED','拒绝旧实例事件','实例已销毁');return false}if(!keys.includes(field)||!this.derived[field].active){this.log('EVENT_REJECTED','拒绝字段事件','字段不存在或当前不适用');return false}const f=this.plan.fields[field];if(f.type==='enum'&&value!==''&&!f.options.some(o=>o.value===value)||f.type==='string'&&(typeof value!=='string'||value.length>120)||f.type==='number'&&value!==null&&(typeof value!=='number'||!Number.isFinite(value))){this.log('EVENT_REJECTED','拒绝类型不匹配的输入',field);return false}this.invalidate('草稿版本改变');this.revision++;this.draft[field]=value;if(field==='company')this.selection=null;this.recompute();this.log('FIELD_CHANGED','更新草稿并重新计算',`${field} → ${JSON.stringify(value)}；联动顺序 ${this.plan.order.join(' → ')}`);this.emit();return true}
 startSearch(){if(!this.live||!this.derived.company.active||this.plan.fields.company.plugin!=='companySearch'||empty(this.draft.company))return null;this.invalidate('被新搜索替代');const task={id:`${this.instanceId}:q${++this.requestSequence}`,instanceId:this.instanceId,revision:this.revision,query:this.draft.company};this.pending[task.id]=task;this.searchStatus='pending';this.log('SEARCH_STARTED','发起模拟公司搜索',`${task.id} · 绑定草稿版本 v${task.revision}`);this.emit();return clone(task)}
 settleSearch(task,results){const owned=this.pending[task.id];if(!this.live||!owned||owned.revision!==task.revision||owned.query!==task.query||task.instanceId!==this.instanceId||task.revision!==this.revision||task.query!==this.draft.company||!this.derived.company.active){this.log('STALE_RESULT_DROPPED','丢弃过期异步结果',`${task.id} · 实例、版本、输入或字段适用性已改变`);this.emit();return false}delete this.pending[task.id];if(!Array.isArray(results)||results.length>20||results.some(x=>!plain(x)||typeof x.id!=='string'||typeof x.name!=='string'||x.id.length>80||x.name.length>120||!x.id||!x.name)){this.searchStatus='error';this.log('PLUGIN_CONTRACT_REJECTED','拒绝插件返回值','公司搜索结果不符合 { id, name } 数组契约');this.emit();return false}this.searchStatus=results.length?'ready':'empty';this.suggestions=results.map(x=>({id:x.id,name:x.name}));this.log('SEARCH_ACCEPTED','接收当前搜索结果',`${results.length} 条虚构公司数据；等待用户选择`);this.emit();return true}
 selectCompany(id){if(!this.live||!this.derived.company.active)return false;const item=this.suggestions.find(x=>x.id===id);if(!item)return false;this.invalidate('已选择公司');this.revision++;this.draft.company=item.name;this.selection=clone(item);this.recompute();this.log('COMPANY_SELECTED','写入结构化公司信息',`${item.name} · ${item.id}`);this.emit();return true}
 project(){const data={};for(const id of this.plan.order){if(!this.derived[id].active||empty(this.draft[id]))continue;data[id]=id==='company'&&this.plan.fields.company.plugin==='companySearch'?(this.selection?clone(this.selection):null):this.draft[id]}return data}
 submit(){if(!this.live)return {ok:false,errors:{instance:'实例已销毁'}};this.validate();const ok=Object.keys(this.errors).length===0;this.log(ok?'SUBMISSION_READY':'SUBMISSION_BLOCKED',ok?'生成可提交数据':'校验未通过',ok?'仅生成本地数据，没有发送网络请求':Object.values(this.errors).join('；'));this.emit();return {ok,errors:clone(this.errors),payload:ok?this.project():null}}
 dispose(){if(!this.live)return;this.invalidate('机构切换 / 实例销毁');this.live=false;this.log('INSTANCE_DISPOSED','销毁旧运行实例','晚到回调仍会被实例边界拒绝');}
 view(){return clone({instanceId:this.instanceId,tenant:this.plan.tenant.id,revision:this.revision,live:this.live,draft:this.draft,derived:this.derived,errors:this.errors,selection:this.selection,pending:this.pending,searchStatus:this.searchStatus,suggestions:this.suggestions,payloadPreview:this.project()})}
}
export const MOCK_COMPANIES=deepFreeze([{id:'demo-001',name:'星河示例科技有限公司'},{id:'demo-002',name:'云杉示例设计有限公司'},{id:'demo-003',name:'远山示例软件有限公司'}]);
export function mockSearch(query){return clone(MOCK_COMPANIES.filter(x=>x.name.includes(query.trim())))}
export function brokenConfig(tenant,kind){const c=clone(TENANTS[tenant]);if(kind==='type')c.fields.income={...c.fields.income,type:'string'};if(kind==='cycle'){c.fields.company={...c.fields.company,activeWhen:{field:'income',op:'eq',value:5000}};c.fields.income={...c.fields.income,activeWhen:{field:'company',op:'eq',value:'星河'}};}if(kind==='constraint')c.fields.income={...c.fields.income,min:-1};if(kind==='reference')c.fields.company={...c.fields.company,activeWhen:{field:'missing',op:'eq',value:'x'}};return c}
