import {applyDataChange,setValue,nodePath} from './change-data.mjs';
import {planModeling} from './modeling-commands.mjs';
import {checkCage} from './modeling-check.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {normalizedWeights} from './skin-weights.mjs';
import {spanPoint,matchesSpanVertex,pinEvidence} from './limb-local-pin.mjs';

export function contactWeights(mesh,anchors,bones){
  checkCage(mesh);
  if(!Array.isArray(anchors)||anchors.length<2)throw Error('多点衣料绑定至少需要两个材料锚');
  const pins=new Map(),used=new Set();
  for(const {vertex,weights} of anchors){
    if(!Number.isSafeInteger(vertex)||!mesh.vertices[vertex]||pins.has(vertex))throw Error('接触锚的网格顶点无效或重复');
    if(!weights||Array.isArray(weights)||!Object.keys(weights).length||Object.entries(weights).some(([id,w])=>!bones.has(id)||!Number.isFinite(w)||w<=0||w>1))throw Error('锚需要 0 到 1 之间的正权重和已存在的骨');
    const row=normalizedWeights(weights);pins.set(vertex,row);for(const id of Object.keys(row))used.add(id);
  }
  const neighbors=mesh.vertices.map(()=>new Map());
  for(const tri of mesh.triangles)for(let k=0;k<3;k++){
    const a=tri[k],b=tri[(k+1)%3],p=mesh.vertices[a],q=mesh.vertices[b];
    const conductance=1/Math.hypot(p[0]-q[0],p[1]-q[1]);
    neighbors[a].set(b,conductance);neighbors[b].set(a,conductance);
  }
  const reachable=new Set(pins.keys());
  for(const a of reachable)for(const b of neighbors[a].keys())reachable.add(b);
  if(reachable.size!==neighbors.length)throw Error('有未连接到任何接触锚的独立网格片，请补一个锚');
  const keys=[...used],rows=mesh.vertices.map((_,i)=>Float64Array.from(keys,id=>pins.has(i)?(Object.hasOwn(pins.get(i),id)?pins.get(i)[id]:0):1/keys.length));
  const free=mesh.vertices.flatMap((_,i)=>pins.has(i)?[]:[i]),epsilon=1e-8,limit=2048;
  let change=Infinity;
  for(let step=0;step<limit&&change>epsilon;step++){
    change=0;
    for(const i of free){
      const next=new Float64Array(keys.length);let total=0;
      for(const [j,k] of neighbors[i]){total+=k;rows[j].forEach((v,b)=>next[b]+=k*v);}
      next.forEach((v,b)=>{const value=v/total;change=Math.max(change,Math.abs(value-rows[i][b]));rows[i][b]=value;});
    }
  }
  if(change>epsilon)throw Error('网格锚间距太大，权重尚未收敛；可增加材料锚或简化此处网格');
  return rows.map((row,i)=>pins.get(i)??normalizedWeights(Object.fromEntries(keys.map((k,j)=>[k,row[j]]))));
}

function settings(model,cmd){
  const partIndex=model.structure?.parts.findIndex(p=>p.id===cmd.id)??-1,part=model.structure?.parts[partIndex];
  if(part?.status!=='confirmed'||!part.targets.includes(cmd.target))throw Error('请先局部确认包含所选绘图的部件');
  const fingerprint=sourceFingerprint(model);
  if(part.confirmation?.sourceFingerprint!==fingerprint)throw Error('原画依据已改变，请先重新确认这个部件');
  if(typeof cmd.note!=='string'||!cmd.note.trim())throw Error('请记录本次接触归属的依据');
  const rig=model.rig,skin=rig.skins?.find(s=>s.target===cmd.target),curve=rig.curves?.find(s=>s.target===cmd.target);
  if(!cmd.replace||cmd.replace.skin!==(skin?.id??null)||cmd.replace.curve!==(curve?.id??null))throw Error('接触处的蒙皮或曲线已经改变，请查看当前绑定再替换');
  if(cmd.owner!=null&&!model.structure.parts.some(p=>p.id===cmd.owner))throw Error('指定的逻辑归属部件不存在');
  if((rig.meshLinks??[]).some(l=>l.target===cmd.target))throw Error('材质链接实例由源网格驱动，请先在源件改接触');
  return {part,partIndex,fingerprint,skin,curve};
}

function updatedSkin(model,cmd,skin){
  const bind=cmd.binding,bones=new Set((model.rig.bones??[]).map(b=>b.id));
  if(!['fixed','rigid','anchors'].includes(bind?.mode))throw Error('请选择解绑、随骨或多锚');
  const next={...skin,id:skin?.id??('contact/'+cmd.target),target:cmd.target};
  delete next.weights;delete next.vertexWeights;
  if((model.rig.skins??[]).some(s=>s.id===next.id&&s.target!==cmd.target))throw Error('接触蒙皮 ID 已被其他部件占用');
  if(bind.mode==='rigid'){
    if(!bones.has(bind.bone))throw Error('指定的运动父骨不存在');
    next.weights={[bind.bone]:1};
  }else if(bind.mode==='anchors'){
    if(skin?.mesh&&bind.mesh)throw Error('此处已有可编辑网格，请使用其中的顶点或先单独迁移拓扑');
    next.mesh=skin?.mesh??bind.mesh;
    next.vertexWeights=contactWeights(next.mesh,bind.anchors,bones);
  }else{
    const targetPath=nodePath(model,cmd.target);
    for(const r of [...(model.rig.skins??[]).filter(s=>s.weights||s.vertexWeights),...(model.rig.curves??[])]){
      const parent=nodePath(model,r.target);
      if(parent.length<targetPath.length&&parent.every((n,i)=>targetPath[i]===n))throw Error('解除自身绑定后仍会随源祖先运动，请选择参考骨或先拆分祖先 '+r.target);
    }
    if(!next.mesh)return null;
  }
  return next;
}

export function planContactBinding(model,index,cmd){
  if(cmd.op!=='structure.bindContact')return null;
  const {part,partIndex,fingerprint,skin,curve}=settings(model,cmd),next=updatedSkin(model,cmd,skin);
  const staged={...model,rig:structuredClone(model.rig)},deltas=[];
  function stage(command){
    for(const d of planModeling(staged,index,command)){applyDataChange(staged,d,'after');deltas.push(d);}
  }
  if(curve)stage({op:'curve.remove',id:curve.id});
  if(next)stage({op:'skin.set',value:next});
  else if(skin){
    if(Object.keys(skin.weightLocks??{}).length)throw Error('请先解锁需移除的骨权重');
    stage({op:'skin.remove',id:skin.id});
  }
  const review={source:'local-confirmation',target:cmd.target,mode:cmd.binding.mode,
    previous:{skin:skin?.id??null,curve:curve?.id??null},skin:next?.id??null,note:cmd.note,sourceFingerprint:fingerprint,revision:model.revision};
  if(cmd.binding.mode==='rigid')review.bone=cmd.binding.bone;
  if(cmd.limbChoice){
    const report=model.structure.limbOwnership,observation=report?.parts.find(p=>p.target===cmd.target);
    const {segment,existingBone}=cmd.limbChoice;
    if(cmd.binding.mode!==(cmd.limbChoice.point?'anchors':'rigid')||report?.sourceFingerprint!==fingerprint||!observation||!Object.hasOwn(report.axes,segment)||
       typeof existingBone!=='boolean')throw Error('所选肢体归属缺少当前原稿观测');
    const reviewedJoints=report.axes[segment].reviewedJoints??[];
    const axisSource=reviewedJoints.length?'locally-reviewed-joints':'observed-joints';
    review.limb={segment,modelChoice:observation.selected,source:report.jointSource,method:report.method,
      rgbSha256:report.rgbSha256,axisSource:existingBone?'specified-rig-bone':axisSource,visiblePixels:observation.visiblePixels};
    if(reviewedJoints.length)review.limb.reviewedJoints=[...reviewedJoints];
    if(cmd.limbChoice.point){
      const row=spanPoint(report,cmd.target,cmd.limbChoice.point),vertex=cmd.limbChoice.vertex;
      const frame=pinEvidence(row).materialFrame;
      if(row.selected!==segment||!matchesSpanVertex(frame,next?.mesh?.vertices[vertex]))throw Error('局部接触顶点与观测不符');
      review.limb.local={xy:[...row.xy],material:[...frame.point],method:row.overlapEvidence?report.overlapMethod:report.localMethod,vertex};
      if(row.overlapEvidence)review.limb.local.behind=row.overlapEvidence.behind;
    }
  }
  if(cmd.binding.mode==='anchors')review.anchors=structuredClone(cmd.binding.anchors);
  const contacts=[...(part.contactBindings??[]).filter(c=>c.target!==cmd.target),review];
  deltas.push(setValue(model,['structure','parts',partIndex],{...part,...(Object.hasOwn(cmd,'owner')?{owner:cmd.owner}:{}),contactBindings:contacts}));
  return deltas;
}
