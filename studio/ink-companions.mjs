import {at,invert} from './geometry.mjs';
import {listSplice,nodePath,setValue} from './change-data.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {assertCanRemove} from './vector-references.mjs';

function append(model,key,items){
  const path=['rig',key],list=model.rig[key];
  return list?listSplice(model,path,list.length,0,items):setValue(model,path,items);
}

function masterBinding(rig,id){
  const curve=rig.curves?.find(c=>c.target===id),skin=rig.skins?.find(s=>s.target===id);
  if(curve)return {sourceKind:'curve',source:curve.id};
  if(skin?.mesh)return {sourceKind:'skin',source:skin.id};
  if(skin?.weights&&!rig.forms?.some(f=>f.target===id)&&!rig.physics?.some(p=>p.target===id)&&
    !rig.deformers?.some(d=>d.targets.includes(id)))return {weights:skin.weights};
  throw Error('请先给主体绑定静止权重、网格或曲线。带额外独立变形的刚性表面需要共用材质网格');
}

function localStencil(model,index,id,rows){
  const item=layoutGeometry(model,index,{ids:[id],measure:false}).entries.get(id);
  if(!item?.matrix)throw Error('局部线稿需要可还原的静止 SVG 父坐标');
  if(!Array.isArray(rows)||!rows.length||rows.flat().length>24000)throw Error('缺少有效的局部线稿选区');
  const matrix=invert(item.parent);
  return rows.map(ring=>{
    if(!Array.isArray(ring)||ring.length<3)throw Error('选区边界需要闭合');
    const points=ring.map(p=>{
      if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))throw Error('选区含无效坐标');
      return at(matrix,p).map(v=>Number(v.toFixed(7))).join(' ');
    });
    return 'M'+points.join('L')+'Z';
  }).join('');
}

function boundSource(rig,id){
  return [...(rig.skins??[]),...(rig.curves??[]),...(rig.meshLinks??[]),...(rig.forms??[]),...(rig.physics??[]),
    ...(rig.surfaces??[]),...(rig.strands??[])].some(s=>s.target===id||s.targets?.includes(id))||
    rig.deformers?.some(d=>d.targets.includes(id))||rig.bone?.members?.includes(id);
}

function removeInk(model,index,id){
  const rig=model.rig,i=rig.inkBindings?.findIndex(r=>r.id===id)??-1;
  if(i<0)throw Error('找不到已确认的伴随线稿 '+id);
  const record=rig.inkBindings[i],changes=[listSplice(model,['rig','inkBindings'],i,1,[])];
  const links=rig.meshLinks??[],j=links.findIndex(l=>l.id===id);
  if(j>=0)changes.push(listSplice(model,['rig','meshLinks'],j,1,[]));
  if(record.mode==='local'){
    const remaining={...model,rig:{...rig,inkBindings:rig.inkBindings.filter(r=>r!==record),meshLinks:links.filter(l=>l.id!==id)}};
    const defs=index.get(id+'-defs'),piece=index.get(record.piece);
    if(defs?.length!==3||defs[2][1]?.id!==record.stencil||piece?.length!==2)throw Error('请先移出线稿选区或容器中新增的子对象');
    for(const node of [piece,defs])assertCanRemove(remaining,node);
    const loc=[piece,defs].map(n=>nodePath(model,n[1].id)).sort((a,b)=>b.at(-1)-a.at(-1));
    for(const p of loc)changes.push(listSplice(model,p.slice(0,-1),p.at(-1),1,[]));
  }
  return changes;
}

export function planInkBindings(model,index,cmd){
  if(cmd.op==='structure.unbindInk')return removeInk(model,index,cmd.id);
  if(cmd.op!=='structure.bindInk')return null;
  const e=cmd.evidence,sel=cmd.selections;
  if(e?.schema!==1||e.basis!=='rest-svg-edge-and-native-removal'||e.sourceFingerprint!==sourceFingerprint(model)||
    index.get(e.owner)?.[0]!=='path')throw Error('请重新测量当前源 SVG 的主体和伴随线稿');
  if(!Array.isArray(sel)||!sel.length||sel.length>72||new Set(sel.map(s=>s.target)).size!==sel.length||
    typeof cmd.note!=='string'||!cmd.note.trim())throw Error('请选择独立的线稿并记录确认依据');
  const rig=model.rig,master=masterBinding(rig,e.owner),records=[],links=[],inserts=[];
  for(const s of sel){
    const measured=e.candidates?.find(c=>c.target===s.target);
    if(index.get(s.target)?.[0]!=='path'||s.target===e.owner||!['whole','local'].includes(s.mode)||
      !['local-review','whole-candidate','surface-review'].includes(measured?.decision))throw Error('该绘片缺少可用的局部原画贡献证据 '+s.target);
    if(s.mode==='whole'&&measured.decision==='local-review')throw Error('此绘片还服务其他区域或缺少叠绘证据，请局部圈选 '+s.target);
    if(rig.inkBindings?.some(r=>r.target===s.target)||boundSource(rig,s.target))throw Error('源笔触已有运动归属，请先检查已有绑定 '+s.target);
    const key='ink-'+digestText(JSON.stringify([e.owner,s.target])).slice(0,18);
    const {stencil,...observation}=measured;
    const part={id:key,owner:e.owner,target:s.target,mode:s.mode,binding:master.weights?'shared-weights':'mesh-link',sourceFingerprint:e.sourceFingerprint,
      evidence:structuredClone(observation),note:cmd.note.trim(),confirmedBy:'local-review'};
    let target=s.target;
    if(s.mode==='local'){
      // The editable source path stays where its author placed it. The marker is empty in the rest SVG.
      part.piece=key+'-piece';part.stencil=key+'-stencil';
      const defs=key+'-defs',ids=[part.piece,part.stencil,defs];
      if(ids.some(id=>index.has(id)))throw Error('局部线稿对象 ID 已被占用');
      const d=localStencil(model,index,s.target,stencil),p=nodePath(model,s.target);
      const nodes=[['defs',{id:defs},['path',{id:part.stencil,d,'clip-rule':'evenodd','fill-rule':'evenodd'}]],['g',{id:part.piece}]];
      inserts.push({path:p.slice(0,-1),index:p.at(-1)+1,nodes});target=part.piece;
    }
    if(!master.weights)links.push({id:key,target,...master});
    records.push(part);
  }
  // Insert after each paint in reverse document order so planned sibling indexes remain valid.
  inserts.sort((a,b)=>{
    const x=[...a.path,a.index],y=[...b.path,b.index];
    for(let i=2;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return y[i]-x[i];
    return y.length-x.length;
  });
  const changes=inserts.map(s=>listSplice(model,s.path,s.index,0,s.nodes));
  if(links.length)changes.push(append(model,'meshLinks',links));
  changes.push(append(model,'inkBindings',records));
  return changes;
}

export function checkInkBindings(model,index){
  const rig=model.rig;
  const targets=new Set();
  for(const r of rig.inkBindings??[]){
    const t=r.mode==='local'?r.piece:r.target;
    const master=masterBinding(rig,r.owner),link=rig.meshLinks?.find(s=>s.target===t);
    const valid=master.weights?r.binding==='shared-weights'&&!link&&!rig.skins?.some(s=>s.target===t):
      r.binding==='mesh-link'&&link?.id===r.id&&link.source===master.source&&link.sourceKind===master.sourceKind;
    if(targets.has(r.target)||index.get(r.owner)?.[0]!=='path'||index.get(r.target)?.[0]!=='path'||
      !['whole','local'].includes(r.mode)||r.mode==='local'&&(index.get(r.piece)?.[0]!=='g'||index.get(r.stencil)?.[0]!=='path')||
      !valid)throw Error('伴随线稿的源件、选区或共用绑定不一致，请在主体改权重或解除线稿连接 '+r.id);
    if(r.mode==='local'){
      const parent=id=>nodePath(model,id).slice(0,-1).join('/');
      if(parent(r.target)!==parent(r.piece)||parent(r.target)!==parent(r.id+'-defs')||index.get(r.piece)[1].transform)
        throw Error('源线稿和局部标记需要共用静止父坐标；可先解除连接再改父级');
    }
    targets.add(r.target);
  }
}
