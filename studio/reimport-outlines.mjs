import {at,invert,mul} from './geometry.mjs';
import {walk} from './document-read.mjs';
import {layoutGeometry,pathStyle} from './vector-layout-geometry.mjs';
import {outlineTopology} from './outline-forms.mjs';
import {pathSegments} from './path-data.mjs';
import {matchOutline} from './reimport-outline-match.mjs';

function invalid(message){
  throw Object.assign(Error(message),{at:'reimport.refs',hint:'refs 按原绘片 ID 写全 [旧段号,旧角色,新段号,新角色]，先用 find 的 points 核对新稿。段号从 0 开始'});
}

function explicit(id,points,path,rows){
  if(!Array.isArray(rows))invalid(id+' 需要轮廓点映射数组');
  const seen=new Set(),links=new Map();
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==4)invalid(id+' 的点映射需要四项');
    const [i,role,j,next]=row,from=[i,role],to=[j,next];
    if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j)||typeof role!=='string'||typeof next!=='string')
      invalid(id+' 段号应为整数，角色应为字符串');
    if(!points.has(from.join())||links.has(from.join()))
      invalid(id+' 旧轮廓点不存在或重复 '+from);
    const dest=path[j];
    if(!dest||dest.type==='Z'||!['end','c1','c2','q'].includes(next)||!dest[next]||seen.has(to.join()))
      invalid(id+' 新轮廓点不存在或重复 '+to);
    if((role==='end')!==(next==='end'))invalid(id+' 锚点和控制柄不能互换 '+from);
    links.set(from.join(),to);seen.add(to.join());
  }
  for(const key of points.keys())if(!links.has(key))invalid(id+' 缺少旧轮廓点 '+key+' 的对应');
  return ref=>links.get(ref.join());
}

// Offsets are vectors: translation affects the new ink but never the motion.
function convert(before,after){
  const a=[...before.slice(0,4),0,0],b=[...after.slice(0,4),0,0];
  invert(a);
  if(a.every((v,i)=>v===b[i]))return;
  const matrix=mul(invert(b),a);
  return offset=>{
    const p=at(matrix,offset),[x,y]=at(a,offset),[u,v]=at(b,p);
    if(!p.every(Number.isFinite)||!(Math.hypot(u-x,v-y)<=1e-7))throw Error('轮廓位移换算精度不足');
    return p;
  };
}

function adjust(group,links,topology,vector){
  const changes=[];
  for(const [index,form] of group){
    const refs=form.refs.map(ref=>links.get(ref.join()));
    if(!vector&&form.topology===topology&&refs.every((p,i)=>p.join()===form.refs[i].join()))continue;
    const value={...form,refs,topology};
    if(vector)value.keys=form.keys.map(k=>({...k,value:{offsets:k.value.offsets.map(vector)}}));
    changes.push({index,value});
  }
  return changes;
}

function reconcile(id,group,prior,node,a,b,rows,accept){
  const all=group.map(([,f])=>f),axes=new Set(all.flatMap(f=>f.axes.map(axis=>axis.parameter)));
  const points=new Map(all.flatMap(f=>f.refs.map(p=>[p.join(),p])));
  const old=pathSegments(prior[1].d),fresh=node[0]==='path'?pathSegments(node[1].d??''):[];
  const topology=outlineTopology(fresh),same=topology===outlineTopology(old);
  const info={id,parameters:[...axes].slice(0,4),points:points.size};
  function blocked(reason,remedy='指定 refs'){
    if(same&&!rows&&accept)return {note:{...info,mode:'accepted'}};
    const action=(same&&!rows?'确认沿用旧段号和局部位移可用 accept，或':'请')+remedy+' 或 skip 保留旧绘片';
    return {issue:{reason:'轮廓 '+info.parameters.join('、')+' · '+reason+'。'+action,
      refs:[...points.values()],points:points.size,requiresRefs:!same||!!rows}};
  }
  if(!fresh.length)return {issue:{reason:'轮廓目标必须仍为路径，请 map 对应或 skip',requiresRefs:true}};
  const manual=rows&&explicit(id,points,fresh,rows);
  if(!a||!b||[prior,node].some(n=>pathStyle.test(n[1].style??'')))return blocked('无法核对坐标系或 CSS 变换','先修正变换');
  if(!manual&&prior[1].d===node[1].d&&a.every((v,i)=>v===b[i]))return {};
  try{
    const vector=convert(a,b);
    const match=manual??matchOutline(old,fresh,a,b);
    if(!match)return blocked(same?'新轮廓无法唯一对应':'轮廓拓扑改变');
    const links=new Map();
    for(const [key,p] of points){
      const to=match(p);
      if(!to)return blocked('闭合起点的独立锚点不能合并或拆开');
      links.set(key,to);
    }
    const changes=adjust(group,links,topology,vector);
    const moved=[...links].filter(([from,to])=>from!==to.join()).length;
    return {changes,note:{...info,mode:manual?'manual':'matched',moved,space:!!vector}};
  }catch(e){return blocked(e.message,'先修正变换');}
}

export function reimportOutlines(model,tree,old,fresh,{refs={},accept,skipped}){
  if(!refs||typeof refs!=='object'||Array.isArray(refs))invalid('refs 按原轮廓绘片 ID 填写');
  const groups=new Map(),notes=[],changes=[],issues=new Map();
  for(const [i,form] of (model.rig.outlines??[]).entries()){
    if(!groups.has(form.target))groups.set(form.target,[]);
    groups.get(form.target).push([i,form]);
  }
  if(groups.size)for(const id of skipped)walk(old.get(id),([,a])=>groups.delete(a.id));
  for(const id of Object.keys(refs)){
    if(!groups.has(id)||!fresh.has(id)||!Array.isArray(refs[id]))
      invalid('请核对 refs 的原绘片、映射列表及跳过项 '+id);
  }
  function frames(svg,index){
    let dynamic=model.source.processingInstructions?.length;
    walk(svg,([tag,,...children])=>{if(tag==='style'&&pathStyle.test(children.join('')))dynamic=true;});
    if(dynamic)return new Map();
    return layoutGeometry({view:model.view,source:{svg}},index,
      {ids:groups.keys(),measure:false,includeHidden:true}).entries;
  }
  if(groups.size&&(Object.keys(refs).length||JSON.stringify(tree)!==JSON.stringify(model.source.svg))){
    const before=frames(model.source.svg,old),after=frames(tree,fresh);
    for(const [id,group] of groups){
      if(!fresh.has(id))continue;
      const plan=reconcile(id,group,old.get(id),fresh.get(id),before.get(id)?.matrix,after.get(id)?.matrix,
        Object.hasOwn(refs,id)?refs[id]:null,accept.includes(id));
      if(plan.issue)issues.set(id,plan.issue);
      if(plan.note)notes.push(plan.note);
      if(plan.changes)changes.push(...plan.changes);
    }
  }
  return {groups,notes,changes,issues};
}
