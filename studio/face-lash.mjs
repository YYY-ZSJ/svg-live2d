import {fields} from './ai-cues.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {checkStyle} from './vector-style.mjs';
import {outlineForm} from './ai-outline-fields.mjs';
import {nodePath} from './change-data.mjs';
import {at,closedLidMatrix} from './geometry.mjs';
import {lidProgress,ovalPadding} from './eyelids.mjs';
import {outlineTopology} from './outline-forms.mjs';
import {pathSegments,pointList} from './path-data.mjs';

// Stay in the aperture's parent, above its iris and glints but below foreground art.
function placement(model,eye,before){
  const container=nodePath(model,eye.aperture).slice(0,-1);
  const group=container.reduce((n,k)=>n[k],model);
  const parent=group[1].id;
  if(!parent&&group!==model.source.svg)throw Error('请先命名眼白父组再生成睫线');
  if(before!==undefined){
    if(!before||!group.slice(2).some(n=>Array.isArray(n)&&n[1].id===before))throw Error('lash.before 需要同级前景 ID');
    return {parent,before};
  }
  const {white,iris,light}=eye.members;
  const positions=[...white,...iris,...light].map(id=>{
    const path=nodePath(model,id);
    if(!container.every((k,i)=>path[i]===k))throw Error('跨组眼窗须指定 lash.before 的同级位置');
    return path[container.length];
  });
  const next=group.slice(Math.max(...positions)+1).find(Array.isArray);
  if(next&&!next[1].id)throw Error('请先命名睫线上方的绘片或指定 lash.before');
  return {parent,before:next?.[1].id};
}

function checkControls(rig,aperture,planned=[]){
  const controls=planned.filter(c=>c.op==='form.set'||c.op==='skin.set').map(c=>c.value);
  if([rig.forms,rig.skins,controls].some(list=>list?.some(f=>f.target===aperture)))
    throw Error('眼白已有独立变形，请将转头等控制放到眼组再生成睫线');
  if(rig.outlines?.some(form=>form.target===aperture))
    throw Error('眼窗已有动态轮廓，请按原稿另作睫线轮廓键');
}

// Later operations in the same batch can add a separate deformation to the white.
export function checkLashControls(rig,eyes){
  for(const [surface,parts] of Object.entries(eyes)){
    if(!parts.lash)continue;
    const aperture=rig.eyes.find(eye=>eye.surface===surface)?.aperture;
    try{
      if(!aperture)throw Error('请保留睫线所用的眼窗绑定');
      checkControls(rig,aperture);
    }catch(error){error.at='head.eyes.'+surface;throw error;}
  }
}

const steps=16;

export function makeLash(model,index,eye,input,planned){
  const {id,stroke,width,before}=fields(input,['id','stroke','width','before'],'lash');
  if(typeof id!=='string'||!id.trim()||index.has(id))throw Error('lash.id 需要未使用的绘片名');
  if(!Number.isFinite(width)||width<=0||typeof stroke!=='string')
    throw Error('lash 需要 stroke 颜色和正的 width 线宽');
  checkStyle(index,'stroke',stroke,{visible:true});
  if(eye.members.upper.length)throw Error('已有上睫用 upper，生成新睫线时请去掉 upper');
  checkControls(model.rig,eye.aperture,planned);
  const aperture=layoutGeometry(model,index,{ids:[eye.aperture],includeHidden:true}).entries.get(eye.aperture);
  if(!aperture?.matrix||aperture.error)throw Error(aperture?.error??'无法读取眼白几何，请检查父组和 CSS');
  const [tag,attrs]=index.get(eye.aperture),closed=closedLidMatrix(eye.closedAnchors);
  const d='M'+eye.restUpper.map(p=>p.join(' ')).join('L');
  const create={op:'create',id,tag:'path',...placement(model,eye,before),attrs:{d,stroke,fill:'none',
    'stroke-width':String(width),'stroke-linecap':'round','stroke-linejoin':'round',
    ...attrs.transform&&{transform:attrs.transform}}};
  const segments=pathSegments(d),points=pointList(segments);
  const path={target:id,points,topology:outlineTopology(segments)};
  const height=2*(points[0].y-Math.min(...points.map(p=>p.y)));
  const padding=tag==='path'?undefined:ovalPadding(height);
  const range=Array.from({length:steps+1},(_,i)=>[i/steps,i/steps]);
  // Only the centreline moves. The stroke never inherits a singular lid scale.
  const op=outlineForm(path,eye.parameter,range,6,({x,y},i,k)=>{
    const {upperProgress,pad}=lidProgress(k,padding);
    const dy=(at(closed,[x,y])[1]-y)*upperProgress;
    return [0,dy<0?dy:Math.max(0,dy-pad)];
  });
  if(!op)return [create];
  if(model.rig.outlines?.some(f=>f.id===op.value.id)||planned.some(c=>c.op==='outline.set'&&c.value.id===op.value.id))
    throw Error('轮廓键 '+op.value.id+' 已被占用，请换 lash.id');
  return [create,op];
}
