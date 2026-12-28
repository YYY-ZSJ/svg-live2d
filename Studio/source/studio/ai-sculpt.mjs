import {fields} from './ai-cues.mjs';
import {validParamId} from './parameter-id.mjs';
import {at,invert,rad} from './geometry.mjs';
import {measureFace as measureTargets} from './face-layout.mjs';
import {gridSkin,concentrateGrid,maxGridCells} from './material-grid.mjs';
import {checkedRegion} from './ai-objects.mjs';
import {signedArea} from './keyforms.mjs';
import {weightTimes} from './ai-weights-plan.mjs';
import {inspectMotion,motionSummary} from './ai-weights-motion.mjs';

const defaultCells=16;
export const sculptHelp={
  example:{sculpt:{target:'portrait',grid:[18,20],forms:{
    smile:[[80,122,14,12,-2,-3],[120,122,14,12,2,-3]],
    blink:[{center:[80,75],radius:[18,12],scale:[1,.18],core:.5}]
  }},cues:[{at:.6,values:{smile:1}}]},
  stroke:'[中心X,中心Y,横半径,纵半径,移动X,移动Y]。也可用 center、radius、move、scale、angle 和 core，坐标按原画，core 为内部全力区占半径的比例，0 ≤ core < 1。',
  grid:'[列数,行数] 仅供新建，每轴 1 至 '+maxGridCells+' 个单元，默认各 '+defaultCells+'。细节不足时可用 detail。',
  detail:'建网时可用 detail:[左,上,宽,高]。一半网格均布全图，另一半集中在这块原画区域，总点数不变。',
  edit:'每个参数从 0 到 1。按参数修改同名自动关键形，保留手调格点和原网格。check 可给 from、to、fps，按最终动作检查翻面。'
};
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const positive=p=>pair(p)&&p.every(n=>n>0);

function influence(input,label){
  let raw=input;
  if(Array.isArray(input)&&input.length===6)
    raw={center:input.slice(0,2),radius:input.slice(2,4),move:input.slice(4)};
  const {center,radius,move=[0,0],scale=[1,1],angle=0,core=0}=fields(raw,
    ['center','radius','move','scale','angle','core'],label);
  if(!pair(center)||!positive(radius)||!pair(move)||!positive(scale)||!Number.isFinite(angle)||
    !Number.isFinite(core)||core<0||core>=1)throw Error(label+' 需要中心、正半径、有效变换及 0 ≤ core < 1');
  const c=Math.cos(rad(angle)),s=Math.sin(rad(angle));
  return (p,d)=>{
    const x=p[0]-center[0],y=p[1]-center[1],r=Math.hypot(x/radius[0],y/radius[1]);
    if(r>=1)return;
    const t=Math.min(1,(1-r)/(1-core)),w=t*t*(3-2*t);
    const u=(move[0]+x*(c*scale[0]-1)-y*s*scale[1])*w;
    const v=(move[1]+x*s*scale[0]+y*(c*scale[1]-1))*w;
    d[0]+=u;d[1]+=v;
    return Math.hypot(u,v)>1e-9;
  };
}

// Brushes add in the rest drawing's coordinate system. Deltas are vectors,
// so the inverse only contributes its linear part, including on mirrored artwork.
function offsetsFor(mesh,matrix,rows,label){
  if(!Array.isArray(rows)||!rows.length)throw Error(label+' 需要至少一次局部操作');
  const brushes=rows.map((row,i)=>influence(row,label+'['+i+']'));
  const [a,b,c,d]=invert(matrix),touched=brushes.map(()=>false);
  const offsets=mesh.vertices.map(point=>{
    const root=at(matrix,point),delta=[0,0];
    for(const [i,apply] of brushes.entries())if(apply(root,delta))touched[i]=true;
    return [a*delta[0]+c*delta[1],b*delta[0]+d*delta[1]];
  });
  const missed=touched.indexOf(false);
  if(missed>=0)throw Error(label+'['+missed+'] 未推动任何顶点。检查位置、扩大作用区域或加密网格');
  if(!offsets.some(([x,y])=>Math.hypot(x,y)>1e-9))throw Error(label+' 笔触互相抵消');
  const moved=mesh.vertices.map(([x,y],i)=>[x+offsets[i][0],y+offsets[i][1]]);
  const face=mesh.triangles.findIndex(tri=>signedArea(tri.map(i=>moved[i]))<=0);
  if(face>=0)throw Error(label+' 在形状端点翻面，面 '+face+'。请放宽渐变区或调整相邻笔触');
  return offsets;
}

function formCommands(rig,skin,matrix,parameter,rows,emit){
  const target=skin.target,id='sculpt-'+parameter+'-'+target,label='sculpt.forms.'+parameter;
  if(!validParamId(parameter))throw Error('参数名称无效 '+parameter);
  const old=rig.forms?.find(f=>f.id===id);
  if(old&&(old.target!==target||old.axes.length!==1||old.axes[0].parameter!==parameter||
      old.keys.some(k=>k.locked||!k.generated)))throw Error('原关键形含手调格点、锁定或不同驱动 '+id);
  if(rig.forms?.some(f=>f.id!==id&&f.target===target&&f.axes.some(a=>a.parameter===parameter)))
    throw Error('目标已有同轴关键形 '+parameter);
  const p=rig.parameters[parameter];
  if(p&&(p.min>0||p.max<1||(p.default??0)!==0||p.repeat))throw Error(parameter+' 不能用 0 为静止、1 为目标，请另取参数名');
  if(!p)emit({op:'param.set',id:parameter,value:{min:0,max:1,default:0}},label);
  const offsets=offsetsFor(skin.mesh,matrix,rows,label);
  const key={at:[1],value:{offsets},generated:true};
  emit({op:'form.set',value:{id,target,axes:[{parameter,keys:[0,1]}],keys:[key]}},label);
}

export function planSculpt(model,input,emit){
  const {target,forms,grid,detail,check}=fields(input,['target','forms','grid','detail','check'],'sculpt');
  if(typeof target!=='string'||!target||!forms||typeof forms!=='object'||Array.isArray(forms)||!Object.keys(forms).length)
    throw Error('sculpt 需要原画 target 和按参数分组的 forms');
  if(check!==undefined)fields(check,['from','to','fps'],'sculpt.check');
  const {rig}=model,measurement=measureTargets(model,[target]).get(target);
  const existing=rig.skins?.find(s=>s.target===target);
  let skin;
  try{
    if(grid!==undefined&&(existing?.mesh||!pair(grid)))throw Error('grid 仅供新建网格，已有网格请用 mesh 迁移');
    skin=gridSkin(rig,target,measurement.bounds,...(grid??[defaultCells,defaultCells]));
  }catch(error){error.at='sculpt.grid';throw error;}
  if(detail!==undefined){
    try{
      if(existing?.mesh)throw Error('detail 仅在新建网格时可用，请保留现有网格或先迁移');
      skin={...skin,mesh:concentrateGrid(skin.mesh,measurement,checkedRegion(detail))};
    }catch(error){error.at='sculpt.detail';throw error;}
  }
  if(!existing?.mesh)emit({op:'skin.set',value:{...skin,render:skin.render??'path'}},'sculpt.grid');
  for(const [name,rows] of Object.entries(forms)){
    try{formCommands(rig,skin,measurement.localToRoot,name,rows,emit);}
    catch(error){error.at='sculpt.forms.'+name;throw error;}
  }
  return {target,skin:skin.id,forms:Object.keys(forms).length,vertices:skin.mesh.vertices.length};
}

export function checkSculpt(model,result,check){
  const times=weightTimes(model,check??{},'sculpt.check');
  const report=inspectMotion(model,new Set([result.skin]),times);
  if(report.unresolved){
    const {time,face}=report.worst;
    const error=Error(result.target+' 在 '+time+' 秒发生翻面或过度压缩，面 '+face);
    error.at='sculpt.check';error.hint='查看该时刻重叠的参数，调整作用半径或关键形';throw error;
  }
  return {samples:times.length,...motionSummary(report)};
}
