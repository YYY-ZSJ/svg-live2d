import {fields} from './ai-cues.mjs';
import {outlineForm} from './ai-outline-fields.mjs';
import {editablePaths} from './ai-path-points.mjs';
import {lidProgress} from './eyelids.mjs';
import {findOutline} from './outline-edit.mjs';
import {outlineTopology} from './outline-forms.mjs';
import {pathSegments,pointList} from './path-data.mjs';

function sampleRange(axis,at,ease){
  const rest=axis.default??Math.max(axis.min,Math.min(0,axis.max));
  const keys=Array.isArray(at)?at:[at],end=keys.at(-1);
  if(!['linear','upperLid','lowerLid'].includes(ease))throw Error('ease 需要 linear、upperLid 或 lowerLid');
  const direction=Math.sign(end-rest),range=[[rest,0]];
  if(!keys.length||!direction)throw Error('at 的终点不能是默认值 '+rest);
  for(const t of keys){
    if(!Number.isFinite(t)||t<axis.min||t>axis.max||direction*(t-range.at(-1)[0])<=0)
      throw Error('at 须在参数范围内，从默认值 '+rest+' 向同一方向依次递进');
    const k=(t-rest)/(end-rest);
    const weight=ease==='linear'?k:lidProgress(k)[ease==='upperLid'?'upperProgress':'lowerProgress'];
    if(!(weight>0&&weight<=1))throw Error('无法表示参数位置 '+t+' 的过渡比例');
    range.push([t,weight]);
  }
  return direction<0?range.reverse():range;
}

function destination(to,index){
  if(typeof to==='string'&&to.trim())return pathSegments(to);
  const {id}=fields(to,['id'],'morph.to');
  const path=index.get(id);
  if(typeof id!=='string'||!id||path?.[0]!=='path')throw Error('to 需要 SVG 路径数据或已有 path 的 {id}');
  return pathSegments(path[1].d);
}

// Compare normalized segments, not pointList order. Relative commands and
// implicit handles may have different public indices in the two drawings.
function morphOp(id,node,goal,parameter,range,digits){
  const base=pathSegments(node[1].d),topology=outlineTopology(base);
  if(outlineTopology(goal)!==topology)throw Error(id+' 起止轮廓段序不同，需要 '+topology);
  for(const [i,s] of base.entries()){
    if(s.arc?.some((v,j)=>v!==goal[i].arc[j]))
      throw Error(id+' 第 '+i+' 段圆弧的半径、转角和标志需保持一致');
  }
  const path={target:id,topology,points:pointList(base)};
  const op=outlineForm(path,parameter,range,digits,({segment,role,x,y},i,k)=>{
    const [u,v]=goal[segment][role];
    return [(u-x)*k,(v-y)*k];
  });
  if(!op)throw Error(id+' 没有位移，请核对目标和精度');
  return op;
}

export function planMorph({model,index},ids,input,emit,where){
  const {parameter,at,to,ease='linear',digits}=fields(input,['parameter','at','to','ease','digits'],where);
  const {rig}=model;
  if(typeof parameter!=='string'||!Object.hasOwn(rig.parameters,parameter))
    throw Error('请指定已有参数 parameter');
  if(new Set(ids).size!==ids.length)throw Error('重复的路径 ID');
  const range=sampleRange(rig.parameters[parameter],at,ease),goal=destination(to,index);
  const getPath=editablePaths(model,index,ids);
  for(const id of ids){
    try{
      const {node}=getPath(id);
      if(findOutline(rig,id,parameter)||rig.outlines?.some(f=>f.id===parameter+'-'+id))
        throw Error(id+' 已有绑定或重名，请用 outline.key 局部返修');
      emit(morphOp(id,node,goal,parameter,range,digits),where+'.'+id);
    }catch(error){error.at??=where+'.'+id;throw error;}
  }
}
