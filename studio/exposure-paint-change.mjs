import {nodePath,setValue,removeValue,listSplice,applyDataChange} from './change-data.mjs';
import {planEffectiveStyle} from './vector-style.mjs';
import {validNewId,assertCanRemove} from './vector-references.mjs';
import {localPaintServer,sourcePaintBox} from './exposure-local-paint.mjs';

function attribute(model,target,key,value) {
  const path=[...nodePath(model,target),1,key];
  return value===null?removeValue(model,path):setValue(model,path,value);
}
export function pinContourPaint(model,index,rule,proposal) {
  const {paintBox,paintBinding,target,beforeD}=proposal;
  if(rule.paintFrame!=='keep-visible'||!paintBinding?.dependsOnBox)throw Error('固定材质坐标需要明确选择旧图的可见材质');
  sourcePaintBox(beforeD,paintBox);
  const id=validNewId(index,rule.id+'-completion-paint'),source=paintBinding.server;
  const node=localPaintServer(index,source,id,paintBox);
  const parentPath=nodePath(model,source).slice(0,-1),parent=parentPath.reduce((obj,k)=>obj[k],model);
  const withPaint=new Map(index);withPaint.set(id,node);
  const [fill]=planEffectiveStyle(model,withPaint,{id:target,name:'fill',value:'url(#'+id+')'});
  const record={node,sourceBox:paintBox,attribute:fill.key,before:fill.before,after:fill.after};
  return {record,changes:[attribute(model,target,fill.key,fill.after),listSplice(model,parentPath,parent.length,0,[node])]};
}
export function releaseContourPaint(model,index,target,record) {
  const id=record.node[1].id,actual=index.get(id),a=index.get(target)[1];
  if(JSON.stringify(actual)!==JSON.stringify(record.node)||a[record.attribute]!==record.after)
    throw Error('固定材质或其填色又被编辑，请先撤销相关修改 '+id);
  const restore=attribute(model,target,record.attribute,record.before),probe={...model,source:{...model.source,svg:structuredClone(model.source.svg)}};
  applyDataChange(probe,restore,'after');assertCanRemove(probe,actual);
  const path=nodePath(model,id);return [restore,listSplice(model,path.slice(0,-1),path.at(-1),1)];
}
