import {at,unit} from './geometry.mjs';

const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export function checkAttachments(rig,index,requireDrawing){
  const bones=new Set((rig.bones??[]).map(b=>b.id)),slots=new Map((rig.slots??[]).map(s=>[s.id,s]));
  const clipping=new Map();
  for(const a of rig.attachments??[]){
    if(a.when&&!Object.hasOwn(slots.get(a.when.slot)?.choices??{},a.when.choice))throw Error('附件条件的插槽或选项不存在 '+a.id);
    if(a.kind==='clip'){
      requireDrawing(a.target);const type=index.get(a.resource)?.[0];
      if(!['clipPath','mask'].includes(type)||a.bone!=null)throw Error('裁剪附件需引用目标局部坐标中的 clipPath 或 mask '+a.id);
      const key=a.target+' / '+type,prior=clipping.get(key)??[];
      if(prior.some(p=>!a.when||!p.when||a.when.slot!==p.when.slot||a.when.choice===p.when.choice))
        throw Error('同一对象的裁剪附件需要互斥的插槽选项 '+a.id);
      prior.push(a);clipping.set(key,prior);
    }else{
      if(a.bone!=null&&!bones.has(a.bone))throw Error('附件引用的骨骼不存在 '+a.id);
      if(a.kind==='point'){
        if(!point(a.point)||!Number.isFinite(a.angle??0))throw Error('点附件位置或方向无效 '+a.id);
      }else if(a.kind!=='bounds'||!Array.isArray(a.points)||a.points.length<3||!a.points.every(point))
        throw Error('边界附件需要至少三个局部顶点 '+a.id);
    }
  }
}

export function bindAttachments(rig,get){
  const list=rig.attachments??[],clips=new Map();
  for(const a of list.filter(r=>r.kind==='clip')){
    const node=get(a.target),resource=get(a.resource),key=resource.tagName==='mask'?'mask':'clip-path';
    const group=clips.get(node)??new Map();
    if(!group.has(key))group.set(key,{rules:[],previous:node.style.getPropertyValue(key),priority:node.style.getPropertyPriority(key),applied:false});
    group.get(key).rules.push(a);clips.set(node,group);
  }
  return (skeleton,slots)=>{
    const result=new Map(),active=a=>!a.when||slots[a.when.slot]===a.when.choice;
    for(const [node,properties] of clips)for(const [key,group] of properties){
      const rule=group.rules.find(active);
      if(rule){
        const desired='url("#'+CSS.escape(rule.resource)+'")';
        if(node.style.getPropertyValue(key)!==desired||node.style.getPropertyPriority(key)!=='important')node.style.setProperty(key,desired,'important');
        group.applied=true;
      }else if(group.applied){
        if(group.previous)node.style.setProperty(key,group.previous,group.priority);else node.style.removeProperty(key);group.applied=false;
      }
    }
    for(const a of list){
      const state={kind:a.kind,active:active(a)};
      if(a.kind==='clip')Object.assign(state,{target:a.target,resource:a.resource});
      else{
        const m=skeleton.world.get(a.bone)??unit;
        if(a.kind==='point'){
          state.point=at(m,a.point);const angle=(a.angle??0)*Math.PI/180,x=Math.cos(angle),y=Math.sin(angle);
          state.angle=Math.atan2(m[1]*x+m[3]*y,m[0]*x+m[2]*y)*180/Math.PI;
        }else state.points=a.points.map(p=>at(m,p));
      }
      result.set(a.id,state);
    }
    return Object.fromEntries(result);
  };
}
