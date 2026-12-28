import {indexTree} from './document-read.mjs';
import {at,invert} from './geometry.mjs';
import {pathSegments,pointList} from './path-data.mjs';
import {outlineTopology} from './outline-forms.mjs';
import {findOutline} from './outline-edit.mjs';
import {editablePaths,localOffset} from './ai-path-points.mjs';

// A trusted author script returns canvas displacements. Only ordinary point
// addresses and local offsets enter the transaction, project or player.
function keyRange(rig,parameter){
  const axis=Object.hasOwn(rig.parameters,parameter)?rig.parameters[parameter]:{min:-1,max:1};
  const rest=axis.default??Math.max(axis.min,Math.min(0,axis.max));
  return [axis.min,rest,axis.max].filter((n,i,a)=>!i||n!==a[i-1]).map(n=>[n,Math.sign(n-rest)]);
}

export function outlineForm({target,topology,points},parameter,range,digits,offset){
  if(digits!==undefined&&(!Number.isInteger(digits)||digits<0||digits>100))
    throw Error('digits 应是 toFixed 支持的 0 至 100 整数');
  const id=parameter+'-'+target,refs=[];
  const ends=range.filter(([,side])=>side!==0);
  const keys=ends.map(([n])=>({at:[n],value:{offsets:[]}}));
  for(const [i,p] of points.entries()){
    const offsets=ends.map(([,side])=>{
      const local=offset(p,i,side);
      if(!local.every(Number.isFinite))throw Error(id+' 点 '+i+' 局部位移溢出');
      return digits===undefined?local:local.map(n=>+n.toFixed(digits));
    });
    if(offsets.every(([u,v])=>u===0&&v===0))continue;
    refs.push([p.segment,p.role]);
    keys.forEach((key,j)=>key.value.offsets.push(offsets[j]));
  }
  if(!refs.length)return;
  const axes=[{parameter,keys:range.map(([n])=>n)}];
  return {op:'outline.set',value:{id,target,topology,refs,axes,keys}};
}

function canvasPath(target,{node,matrix}){
  const segments=pathSegments(node[1].d);
  const points=pointList(segments).map(p=>{
    const [x,y]=at(matrix,[p.x,p.y]);
    return {...p,x,y};
  });
  return {target,inverse:invert(matrix),topology:outlineTopology(segments),points};
}

export function outlineFields(model,ids,fields,{digits}={}){
  if(!Array.isArray(ids)||!ids.length||ids.some(v=>typeof v!=='string'||!v)||new Set(ids).size!==ids.length)
    throw Error('请给出不重复的路径 ID 列表');
  const axes=Object.entries(fields??{});
  if(!axes.length||axes.some(([k,f])=>!k||typeof f!=='function'))throw Error('请按参数名提供位移函数');
  const {rig}=model,getPath=editablePaths(model,indexTree(model.source.svg),ids);
  const taken=new Set(rig.outlines?.map(f=>f.id)),ops=[];
  for(const id of ids){
    try{
      const path=canvasPath(id,getPath(id));
      for(const [axis,move] of axes){
        const op=outlineForm(path,axis,keyRange(rig,axis),digits,({x,y,kind},i,side)=>{
          const delta=move(x,y,side,id,i,kind);
          if(!Array.isArray(delta)||delta.length!==2||!delta.every(Number.isFinite))
            throw Error(axis+'-'+id+' 点 '+i+' 方向 '+side+' 应返回有限画布位移 [dx,dy]');
          return localOffset(path.inverse,delta);
        });
        if(!op)continue;
        if(taken.has(op.value.id)||findOutline(rig,id,axis))
          throw Error(op.value.id+' 已有绑定或重名，请用 outline.key 局部返修');
        taken.add(op.value.id);ops.push(op);
      }
    }catch(e){e.at??='outlineFields.'+id;throw e;}
  }
  if(!ops.length)throw Error('没有轮廓位移，请检查范围和精度');
  return ops;
}
