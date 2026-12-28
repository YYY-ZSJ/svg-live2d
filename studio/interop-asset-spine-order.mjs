import {switchKeys,switchSource} from './interop-asset-spine-switch.mjs';
import {propertySampler} from './property-sampler.mjs';
import {indexTree} from './document-read.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

const maxEntries=1024*1024;
const issue=(message,hint='请将同一父级下的全部导出槽位放进一条可编辑的绘序规则')=>bakeIssue('orders',message,hint);
const same=(a,b)=>a===b||a.every((id,i)=>id===b[i]);

export function bakeOrders(model,{snapSteps},clock){
  const [rule,...others]=model.rig.orders??[];
  if(!rule||others.length||rule.parameter)throw issue('需要一条不受参数控制的完整绘序规则');
  const source=switchSource(model,{kind:'order',id:rule.id}),sample=propertySampler(source);
  const targets=new Set(rule.targets);
  const rest=rule.setup?rule.targets:indexTree(model.source.svg).get(rule.parent).slice(2)
    .filter(Array.isArray).map(n=>n[1].id).filter(id=>targets.has(id));
  const {keys,stats}=switchKeys(source,{field:'orders',label:'绘序',id:rule.id,snapSteps,clock,same,
    read:t=>sample(t).orders[rule.id]??rest});
  const report={orderSnapped:stats.snapped,orderMaxShift:stats.maxShift,orderChecks:stats.checks,
    ...stats.snapped&&{orderSourceTime:stats.sourceTime,orderSnappedTime:stats.snappedTime}};
  if(keys.length*rule.targets.length>maxEntries)
    throw issue('绘序键累计超过 '+maxEntries+' 个对象','请减少循环次数或拆分工程');
  const row={id:rule.id,target:rule.id,kind:'order',channel:'sequence',timePrecision:'float32',keys};
  return {row,report:{...report,orderKeys:keys.length}};
}
