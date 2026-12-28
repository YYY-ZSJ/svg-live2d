import {booleanContours} from './path-boolean.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {declarations} from './vector-style.mjs';
import {assertCanRemove} from './vector-references.mjs';
import {nodePath,setValue,listSplice} from './change-data.mjs';

const validRule=r=>r==='nonzero'||r==='evenodd';
function stylesheets(n){
  if(!Array.isArray(n))return false;
  if(n[0]==='style')return /(?:[;{]\s*)(?:fill-rule|all)\s*:/i.test(n.slice(2).join(''));
  return n.slice(2).some(stylesheets);
}
function sourceRule(item,override,hasRules){
  if(override!==undefined){if(validRule(override))return override;throw Error('fillRules 需要 nonzero 或 evenodd：'+item.id);}
  if(hasRules)throw Error('样式表可指定填充规则，请提供所选对象的 fillRules 或在编辑器执行');
  const chain=[];for(let p=item;p;p=p.ancestor)chain.unshift(p.node[1]);
  let result='nonzero';
  for(const a of chain){
    const styles=declarations(a.style??'').filter(x=>x.name==='fill-rule'||x.name==='all');
    const local=styles.filter(x=>x.important).at(-1)??styles.at(-1);
    const literal=(local?.value??a['fill-rule']??'inherit').replace(/\s*!\s*important\s*$/i,'').trim().toLowerCase();
    if(validRule(literal))result=literal;
    else if(literal==='initial')result='nonzero';
    else if(!['inherit','unset'].includes(literal))throw Error('请提供复杂填充样式的实际 fillRules：'+item.id);
  }
  return result;
}
function controlledAncestors(model,items){
  const ids=new Set();
  function collect(v){if(typeof v==='string')ids.add(v);else if(v&&typeof v==='object')for(const value of Object.values(v))collect(value);}
  collect(model.rig);collect(model.structure);
  return items.map(item=>{
    const chain=[];for(let p=item.ancestor;p;p=p.ancestor)if(ids.has(p.id))chain.push(p.id);
    return JSON.stringify(chain);
  });
}
function reverseTreeOrder(a,b){
  for(let i=2;i<Math.min(a.length,b.length);i++)if(a[i]!==b[i])return b[i]-a[i];
  return b.length-a.length;
}
export function planBoolean(model,index,cmd){
  const ids=cmd.ids;
  if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||ids.some(id=>index.get(id)?.[0]!=='path'))throw Error('请选择至少两条不同的已存在源路径，第一条作为主体');
  const scene=layoutGeometry(model,index,{ids,measure:false}),hasRules=stylesheets(model.source.svg);
  const items=ids.map(id=>{
    const it=scene.entries.get(id);
    if(!it?.matrix)throw Error('找不到静止 SVG 坐标，或变换由 CSS 控制：'+id);
    assertCanRemove(model,it.node);
    return it;
  });
  if(new Set(controlledAncestors(model,items)).size!==1)throw Error('路径属于不同的运动或结构父级，请先在无绑定副本上运算');
  const inputs=items.map(it=>({id:it.id,d:it.node[1].d??'',matrix:it.matrix,fillRule:sourceRule(it,cmd.fillRules?.[it.id],hasRules)}));
  const tolerance=cmd.tolerance??Math.max(...model.view.slice(2))*1e-4;
  const {d,...metrics}=booleanContours(inputs,cmd.operation,tolerance);
  const locations=items.map(it=>nodePath(model,it.id));
  const provenance={operation:cmd.operation,result:ids[0],tolerance,...metrics,
    operands:items.map((it,i)=>({id:it.id,parent:it.ancestor?.id??null,sourcePath:locations[i].slice(2),node:it.node,matrix:it.matrix,fillRule:inputs[i].fillRule}))};
  const existing=model.provenance?.pathBooleans;
  let record;
  if(existing)record=listSplice(model,['provenance','pathBooleans'],existing.length,0,[provenance]);
  else if(model.provenance)record=setValue(model,['provenance','pathBooleans'],[provenance]);
  else record=setValue(model,['provenance'],{pathBooleans:[provenance]});
  const out=[record,{scope:'attr',id:ids[0],key:'d',before:items[0].node[1].d??null,after:d}];
  for(const p of locations.slice(1).sort(reverseTreeOrder))out.push(listSplice(model,p.slice(0,-1),p.at(-1),1,[]));
  return out;
}
