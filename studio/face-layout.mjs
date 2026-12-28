import {indexTree} from './document-read.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {sourceMeasurement} from './source-measure.mjs';
import {at,invert} from './geometry.mjs';

// A rotated bounding rectangle cannot be inverted to recover the local shape.
// Re-measure just that subtree without its outer transform, keeping path and use geometry.
function localBox(model,index,item){
  const toLocal=invert(item.matrix);
  if(item.matrix[1]||item.matrix[2]){
    const [tag,attrs,...children]=item.node;
    const source={svg:['svg',{},[tag,{...attrs,transform:''},...children]]};
    const local=layoutGeometry({...model,source},index).entries.get(item.id);
    if(!local?.bounds)throw Error('无法计算局部轮廓 '+item.id);
    return local.bounds;
  }
  const [left,top,right,bottom]=item.bounds;
  const [x,y]=at(toLocal,[left,top]),[x2,y2]=at(toLocal,[right,bottom]);
  return [Math.min(x,x2),Math.min(y,y2),Math.max(x,x2),Math.max(y,y2)];
}

export function measureFace(model,ids){
  const index=indexTree(model.source.svg);
  const {entries}=layoutGeometry(model,index,{ids}),result=new Map();
  for(const id of ids){
    const item=entries.get(id);
    if(!item?.bounds)throw Error(id+' · '+(item?.error??'需要可见的独立矢量图层'));
    const [x,y,r,b]=localBox(model,index,item),ancestors=[];
    for(let p=item.ancestor;p?.ancestor;p=p.ancestor)if(p.id)ancestors.push(p.id);
    if(!(r>x&&b>y))throw Error(id+' · 图层没有可测面积');
    result.set(id,sourceMeasurement({x,y,width:r-x,height:b-y},item.matrix,ancestors));
  }
  return result;
}
