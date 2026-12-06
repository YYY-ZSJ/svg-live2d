import {footStackCandidates} from './footwear-stack.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {layoutGeometry,unionBounds} from './vector-layout-geometry.mjs';
import {at,invert} from './geometry.mjs';
import {boxInFrame,regionFrame} from './skin-regions.mjs';

// Owning a whole shoe paint and sharing only the ankle-side portion of a contour are separate decisions.
export function attachFootStack(model,index,cmd){
  const {side,note,parts,shared=[],depth}=cmd,s=model.structure,rig=model.rig,base='foot-stack-'+side,part=s?.parts.find(p=>p.id==='review/'+base);
  const bone=rig.bones?.find(b=>b.id==='auto/review/'+base),fp=sourceFingerprint(model);
  if(bone?.evidence?.basis!=='reviewed-foot-stack'||!part||s.sourceFingerprint!==fp||bone.evidence.sourceFingerprint!==fp)throw Error('请先建立基于当前原画的同侧踝轴');
  if(typeof note!=='string'||!note.trim()||!(Number.isFinite(depth)&&depth>0))throw Error('请填写接缝依据和正的过渡宽度');
  if(!Array.isArray(parts)||!parts.length||!Array.isArray(shared)||new Set([...parts,...shared]).size!==parts.length+shared.length)throw Error('请分别选择同侧鞋面与额外共用的原件');
  const candidates=new Map(footStackCandidates(model,side).map(c=>[c.id,c])),selected=parts.map(id=>candidates.get(id));
  if(selected.some(v=>!v)||shared.some(id=>!index.has(id)))throw Error('当前鞋面侧别或共享原件缺少依据');
  const paints=selected.map(v=>v.target),targets=[...paints,...shared],owned=new Set(part.targets);
  if(new Set(targets).size!==targets.length||[...owned].some(id=>!paints.includes(id)))throw Error('须保留已有鞋面并明确选择不同的共享原件');
  const cage=base+'/contact',fixed=base+'/fixed';
  if(rig.bones.some(b=>b.id===fixed)||rig.skins?.some(k=>k.id===cage)||rig.meshLinks?.some(k=>targets.some(id=>k.id===cage+'/'+id)))throw Error('已有接缝曲面，请在蒙皮面板调整或撤销后重设');
  const prior=(rig.skins??[]).filter(k=>owned.has(k.target));
  if(prior.length!==owned.size||prior.some(k=>k.mesh||k.id!==bone.id+'/'+k.target||Object.keys(k.weights??{}).length!==1||k.weights[bone.id]!==1))throw Error('已有鞋面蒙皮经过编辑，请保留自定权重并手工迁移');
  const preserved=new Set([...(rig.skins??[]).filter(k=>!prior.includes(k)),...(rig.curves??[]),...(rig.meshLinks??[]),...(rig.forms??[]),...(rig.physics??[])].map(v=>v.target).filter(Boolean));
  function check(node,inside,controlled){
    if(!Array.isArray(node))return;
    const id=node[1].id,selected=targets.includes(id);
    if((inside||selected)&&(controlled||preserved.has(id))||inside&&selected)throw Error('所选接缝与既有控制或另一选区重叠 '+id);
    for(const child of node.slice(2))check(child,inside||selected,controlled||preserved.has(id));
  }
  check(model.source.svg,false,false);
  if(!cmd.seam)throw Error('请给出原画接缝的两个端点');
  let frame=cmd.seam,back=invert(regionFrame(frame));
  if(at(back,part.axis.tip)[1]<0){frame=[...frame].reverse();back=invert(regionFrame(frame));}
  const layout=layoutGeometry(model,index,{ids:targets});
  if(targets.some(id=>!layout.entries.get(id)?.bounds))throw Error('所选鞋面或共享原件缺少可测的矢量范围');
  const boxes=paints.map(id=>layout.entries.get(id).bounds);
  const local=boxes.map(box=>boxInFrame(back,box)),[l,,r,b]=unionBounds(local);
  const master=shared[0]??paints[local.findIndex(v=>v[3]===b)];
  if(!(b>depth))throw Error('过渡宽度超出鞋面或接缝位于选区之外');
  const box=[l-depth,depth,r+depth,b+depth];
  return [{op:'structure.part',id:base,kind:part.kind,owner:part.owner,axis:part.axis,targets:paints,note},
    ...prior.map(k=>({op:'skin.remove',id:k.id})),{op:'skeleton.set',value:{id:fixed,x:0,y:0,length:1,angle:0,
      evidence:{basis:'reviewed-material-contact',side,sourceFingerprint:fp,parts:[...parts],sharedTargets:[...shared],seam:cmd.seam,depth,note}}},
    {op:'skin.bindRegions',id:cage,target:master,fixedBone:fixed,frame,regions:[{bone:bone.id,box,margin:depth}],note},
    ...targets.filter(id=>id!==master).map(id=>({op:'meshLink.set',value:{id:cage+'/'+id,source:cage,target:id,render:'path'}}))];
}
