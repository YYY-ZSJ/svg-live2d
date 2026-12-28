import {element,fitMaskViewport,viewportCorners,transform,wrap} from './svg-dom.mjs';
import {at,mul,unit,invert} from './geometry.mjs';

export function checkClip(a,rig,index,bones){
  if(a.inverse!==undefined&&typeof a.inverse!=='boolean')throw Error('反向裁剪开关需要布尔值 '+a.id);
  if(a.bounds!=null){
    if(a.resource!=null||a.bone!=null||a.space!=null||!rig.attachments.some(b=>b.kind==='bounds'&&b.id===a.bounds))
      throw Error('裁剪需要唯一的有效边界附件 '+a.id);
    return 'polygon';
  }
  const resource=index.get(a.resource),type=resource?.[0];
  if(!['clipPath','mask'].includes(type)||!['target','root','bone'].includes(a.space??'target'))
    throw Error('裁剪附件需引用 clipPath 或 mask 并指定坐标系 '+a.id);
  if(a.space==='bone'?!bones.has(a.bone):a.bone!=null)throw Error('随骨裁剪需要有效的运动骨 '+a.id);
  if(worldSpace(a)&&(type!=='clipPath'||resource[1].clipPathUnits==='objectBoundingBox'))
    throw Error('整幅与随骨裁剪需要 userSpaceOnUse 单位的 clipPath '+a.id);
  return worldSpace(a)?'world':a.inverse?'mask':type;
}

const worldSpace=a=>a.space==='root'||a.space==='bone';
const reference=id=>'url("#'+CSS.escape(id)+'")';
function createResource(svg,a,tag,attrs){
  let id='studio-cut-'+a.id;
  while(svg.getElementById(id))id+='-';
  const resource=element(tag,{...attrs,id});
  svg.prepend(resource);
  return resource;
}
function localMatrix(svg,node){
  const m=node.getScreenCTM().inverse().multiply(svg.getScreenCTM());
  return [m.a,m.b,m.c,m.d,m.e,m.f];
}

// The wrapper stays outside both the affine instance and its per-triangle replacements.
function masked(target,a,resource){
  const boundary=a.bounds!=null,world=worldSpace(a),node=world||boundary?wrap(target):target,svg=node.ownerSVGElement;
  const box=!world&&!boundary&&(resource.getAttribute('clipPathUnits')==='objectBoundingBox'||resource.tagName==='mask');
  const mask=createResource(svg,a,'mask',{'mask-type':'luminance',maskUnits:'userSpaceOnUse',maskContentUnits:'userSpaceOnUse'});
  const base=element('rect',{fill:'white'}),stencil=element(boundary?'polygon':'rect',{fill:a.inverse?'black':'white'});
  if(boundary)stencil.setAttribute('fill-rule','evenodd');
  else stencil.setAttribute(resource.tagName==='mask'?'mask':'clip-path',reference(a.resource));
  if(a.inverse)mask.append(base);
  mask.append(stencil);
  return {node,key:'mask',id:mask.id,update(state,skeleton){
    fitMaskViewport(svg,node,[mask,base]);
    if(boundary){
      const m=localMatrix(svg,node);
      if(m.every(Number.isFinite))stencil.setAttribute('points',state.points.map(p=>at(m,p)).join(' '));
      return;
    }
    if(box){
      const b=node.getBBox();
      for(const k of ['x','y','width','height'])stencil.setAttribute(k,b[k]);
    }else if(world){
      const frame=skeleton.world.get(a.bone)??unit,m=mul(localMatrix(svg,node),frame);
      if(!m.every(Number.isFinite))return;
      transform(stencil,m);
      const inv=invert(frame),pts=viewportCorners(svg,1).map(p=>at(inv,p));
      for(const [axis,dim,i] of [['x','width',0],['y','height',1]]){
        const row=pts.map(p=>p[i]);
        stencil.setAttribute(axis,Math.min(...row));stencil.setAttribute(dim,Math.max(...row)-Math.min(...row));
      }
    }else fitMaskViewport(svg,node,[stencil]);
  }};
}

function bindRule(a,node,get){
  if(a.bounds!=null)return masked(node,a);
  const resource=get(a.resource);
  if(a.inverse||worldSpace(a))return masked(node,a,resource);
  return {node,key:resource.tagName==='mask'?'mask':'clip-path',id:a.resource};
}

export function bindClips(rig,records,get){
  if(!get||!records.size)return;
  const groups=new Map();
  for(const [a,targets] of records)for(const id of targets){
    const rule=bindRule(a,get(id),get),{node,key}=rule;
    const byKey=groups.get(node)??new Map();
    if(!byKey.has(key))byKey.set(key,{rules:[],previous:node.style.getPropertyValue(key),priority:node.style.getPropertyPriority(key)});
    byKey.get(key).rules.push({a,rule,id});groups.set(node,byKey);
  }
  return (states,skeleton)=>{
    for(const [node,props] of groups)for(const [key,group] of props){
      const chosen=group.rules.find(({a,id})=>{const state=states.get(a.id);return state.active&&(!a.order||state.targets.includes(id));});
      if(chosen){
        const {rule,a}=chosen;rule.update?.(states.get(a.id),skeleton);
        if(group.current!==chosen)node.style.setProperty(key,reference(rule.id),'important');
      }else if(group.current){
        if(group.previous)node.style.setProperty(key,group.previous,group.priority);else node.style.removeProperty(key);
      }
      group.current=chosen;
    }
  };
}
