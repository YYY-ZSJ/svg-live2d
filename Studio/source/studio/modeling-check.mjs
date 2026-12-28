import {checkOutlines} from './outline-forms.mjs';
import {validSequence} from './drawing-order.mjs';
import {checkContact} from './contact-pin.mjs';
import {checkComposite} from './part-blend.mjs';
import {checkPartSwitches} from './part-switch.mjs';
import {checkTint} from './slot-tint.mjs';
import {checkFollow} from './skeleton-follow.mjs';
import {checkMappings,inputSpace} from './channel-mapping.mjs';
import {orderedBones,restBoneFrames} from './skeleton.mjs';
import {checkBonePhysics} from './bone-physics.mjs';
import {checkBlendGroups} from './blend-forms.mjs';
import {signedArea,minimumFaceArea} from './keyforms.mjs';
import {checkCurveDefinitions} from './skin-curve-check.mjs';
import {checkPathRule,guideOrder} from './skeleton-path.mjs';
import {boneChannels,checkAffineChannels,checkTwoBoneAffine} from './skeleton-transform.mjs';
import {checkLocks} from './skin-weights.mjs';
import {checkBindOffsets} from './skin-influences.mjs';
import {checkOutfits} from './modeling-outfits.mjs';
import {checkAttachments} from './modeling-attachments.mjs';
import {checkMeshLinks} from './modeling-mesh-links.mjs';
import {checkRefinements} from './skin-refinement.mjs';
import {checkDeformers} from './modeling-deformers.mjs';
import {checkJointArc} from './skin-joint-arc.mjs';
import {checkFoldGuard} from './skin-fold-guard.mjs';
import {checkSharedEdges} from './skin-shared-edge.mjs';

const finite=Number.isFinite;
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(finite);
const unique=list=>new Set(list).size===list.length;
const string=s=>typeof s==='string'&&s.length>0;
function check(ok,message) { if (!ok) throw Error(message); }
const ids=list=>new Set(list.map(v=>v.id));
const strictlyIncreasing=list=>list.every((v,i)=>!i||v>list[i-1]);
export const drawable=new Set(['g','path','rect','circle','ellipse','line','polygon','polyline','image','use','text']);
export const modelingCollections={partSwitch:'partSwitches',composite:'composites',slider:'sliders',pendulum:'pendulums',blend:'blendGroups',skeleton:'bones',skin:'skins',meshLink:'meshLinks',curve:'curves',form:'forms',outline:'outlines',deformer:'deformers',seam:'sharedEdges',constraint:'constraints',slot:'slots',outfit:'outfits',attachment:'attachments',order:'orders'};

export function checkCage(cage) {
  check(Array.isArray(cage?.vertices)&&cage.vertices.length>=3&&cage.vertices.every(pair),'网格顶点无效');
  check(Array.isArray(cage.triangles)&&cage.triangles.length>0,'网格缺少三角形');
  const edges=new Map(),used=new Set();
  for (const tri of cage.triangles) {
    check(Array.isArray(tri)&&tri.length===3&&tri.every(i=>Number.isInteger(i)&&i>=0&&i<cage.vertices.length),'三角形索引无效');
    check(signedArea(tri.map(i=>cage.vertices[i]))>minimumFaceArea,'静止三角形必须统一为正向且有面积');
    for (let i=0;i<3;i++) {
      const a=tri[i],b=tri[(i+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(',');
      const neighbours=edges.get(key)??[]; neighbours.push(a); edges.set(key,neighbours); used.add(a);
      check(neighbours.length<=2&&unique(neighbours),'网格共享边方向或邻接数无效');
    }
  }
  check(used.size===cage.vertices.length,'有未连接的网格顶点');
}

function checkDrivers(drivers,rig,channels) {
  for (const [name,list] of Object.entries(drivers??{})) {
    check(channels.includes(name)&&Array.isArray(list),'未知驱动通道 '+name);
    for (const d of list) {
      check(Object.hasOwn(rig.parameters,d.parameter)&&finite(d.gain)&&(d.rest==null||finite(d.rest)),'骨骼驱动参数或增益无效');
    }
  }
}

function checkConstraint(c,bones,byId,rig,index,getRest) {
  check(c.requireActiveBones===undefined||typeof c.requireActiveBones==='boolean','约束依赖开关无效');
  check(c.mix==null||(finite(c.mix)&&c.mix>=0&&c.mix<=1),'约束混合超出范围');
  if(c.type==='path'){checkPathRule(c,bones,index,checkDrivers,rig);return;}
  if (c.type==='ik') {
    check(Array.isArray(c.bones)&&[1,2].includes(c.bones.length)&&c.bones.every(b=>bones.has(b)),'IK 骨链无效');
    if (c.bones.length===2) {
      const b=byId.get(c.bones[1]);
      check(b.parent===c.bones[0]&&Math.hypot(b.x,b.y)>1e-9,'双骨 IK 需要相连、不同根点的父子骨');
      checkTwoBoneAffine(b);
    }
    check(['stretch','compress','uniform','preserveVolume'].every(k=>c[k]===undefined||typeof c[k]==='boolean'),'IK 缩放开关需要布尔值');
    check(!c.compress||c.bones.length===1,'只有单骨 IK 可以压缩');
    check(c.solver===undefined||['joint','axis'].includes(c.solver),'双骨求解方式无效');
    check(c.softness===undefined||finite(c.softness)&&c.softness>=0,'IK 软伸直范围无效');
    check(c.targetBone!=null?bones.has(c.targetBone)&&(c.target==null||pair(c.target)):pair(c.target),'IK 目标无效');
    for (let b=byId.get(c.targetBone);b;b=byId.get(b.parent)) check(!c.bones.includes(b.id),'IK 目标不可位于被控骨链内');
    check(c.bend==null||[1,-1].includes(c.bend),'IK 弯曲方向无效'); checkDrivers(c.drivers,rig,['x','y']); return;
  }
  if(c.type==='copy'&&c.mixes!==undefined)return checkFollow(c,byId);
  check(bones.has(c.bone),'约束骨骼不存在');
  if(c.type==='pin')return checkContact(c,rig.bones);
  if (c.type==='physics')return checkBonePhysics(c);
  if (c.type==='limit') { check(finite(c.min)&&finite(c.max)&&c.min<=c.max,'旋转限制无效');return; }
  check(c.type==='copy'&&bones.has(c.from)&&c.bone!==c.from,'复制约束源无效');
  checkMappings(c,byId,getRest);
  check(c.space==null||['local','world'].includes(c.space),'复制约束的空间应为 local 或 world');
  if((c.mappings?inputSpace(c):c.space)==='world')for(let b=byId.get(c.from);b;b=byId.get(b.parent))check(b.id!==c.bone,'世界空间复制的源不可位于被控骨骼之下');
  check((c.channels??['angle']).every(k=>['x','y','angle'].includes(k))&&Object.values(c.offset??{}).every(finite),'复制约束通道无效');
}

export function checkForm(form,rig,vertexCount) {
  const axes=form.axes;
  check(Array.isArray(axes)&&axes.length>0&&axes.length<=4&&unique(axes.map(a=>a.parameter)),'关键形状需要 1 到 4 个不同的参数轴');
  for (const a of axes) {
    const p=rig.parameters[a.parameter];
    check(p&&Array.isArray(a.keys)&&a.keys.length&&a.keys.every(v=>finite(v)&&v>=p.min&&v<=p.max)&&strictlyIncreasing(a.keys),'形状轴键值无效 '+a.parameter);
    if(a.repeat!=null)check(typeof a.repeat==='boolean'&&a.keys.length>1,'循环轴至少需要两个关键值');
    if(a.influence!=null){
      const w=a.influence;
      check(Array.isArray(w)&&w.length===3&&w.every(finite)&&w[0]>=p.min&&w[2]<=p.max&&
        w[0]<=w[1]&&w[1]<=w[2]&&w[0]<w[2],'修正形影响范围需在参数值域内，满足 起点 ≤ 峰值 ≤ 终点，且起点与终点不同 '+a.parameter);
    }
  }
  if(form.arc!=null)check(axes.length===1&&pair(form.arc),'弧形插值需要单轴和圆心 [x,y]');
  check(!form.pivot||pair(form.pivot),'形状旋转中心无效');
  check(Array.isArray(form.keys)&&unique(form.keys.map(k=>k.at.join(','))),'重复的形状格点');
  for (const k of form.keys) {
    check(k.at.length===axes.length&&axes.every((a,i)=>a.keys.includes(k.at[i])),'形状格点不在轴上');
    const v=k.value;
    check(v&&Object.keys(v).every(s=>['move','angle','scale','visible','opacity','offsets'].includes(s)),'未知的关键形状属性');
    check((v.move==null||pair(v.move))&&(v.scale==null||pair(v.scale))&&(v.angle==null||finite(v.angle)),'关键形状的变换无效');
    check((v.opacity==null||finite(v.opacity)&&v.opacity>=0&&v.opacity<=1)&&(v.visible==null||typeof v.visible==='boolean'),'关键形状的可见性无效');
    if (v.offsets!=null) check(vertexCount>0&&Array.isArray(v.offsets)&&v.offsets.length===vertexCount&&v.offsets.every(pair),'格点位移必须对应同一目标的网格顶点');
  }
}

function checkWeights(weights,bones) {
  check(weights&&typeof weights==='object'&&!Array.isArray(weights)&&Object.keys(weights).length>0,'需要骨骼权重');
  const entries=Object.entries(weights);
  check(entries.every(([id,w])=>bones.has(id)&&finite(w)&&w>=0)&&entries.some(([,w])=>w>0),'权重必须非负且引用存在的骨骼');
}

export function validateModeling(rig,index,tree) {
  for (const key of Object.values(modelingCollections)) {
    const list=rig[key]??[];
    check(Array.isArray(list)&&list.every(v=>v&&string(v.id))&&unique(list.map(v=>v.id)),'建模条目的 ID 为空或重复 '+key);
  }
  const bones=rig.bones??[],boneIds=ids(bones),byId=new Map(bones.map(b=>[b.id,b]));
  const ordered=orderedBones(bones),minimumAreas=new Map();
  checkCurveDefinitions(rig,index,checkCage);
  for (const b of ordered) {
    check([b.x,b.y,b.angle,b.length].every(finite)&&b.length>0,'骨骼坐标、角度或长度无效 '+b.id);
    checkDrivers(b.drivers,rig,boneChannels);
    minimumAreas.set(b.id,checkAffineChannels(b,rig.parameters,minimumAreas.get(b.parent)));
  }
  const requireObject=id=>check(index.has(id),'找不到 SVG 对象 '+id);
  const requireDrawing=id=>check(drawable.has(index.get(id)?.[0]),'请指定 SVG 可绘制对象 '+id);
  const skins=rig.skins??[];check(unique(skins.map(s=>s.target)),'同一 SVG 对象只能有一个蒙皮');
  for (const s of skins) {
    requireDrawing(s.target);
    if(s.render!=null)check(s.mesh&&['path','sample'].includes(s.render),'蒙皮材质绘制方式应为网格上的 path 或 sample');
    checkLocks(s,boneIds);checkBindOffsets(s,boneIds);checkFoldGuard(s);checkJointArc(s,bones);
    if (s.mesh) {
      checkCage(s.mesh);checkRefinements(s.mesh);
      if (s.vertexWeights!=null) {
        check(Array.isArray(s.vertexWeights)&&s.vertexWeights.length===s.mesh.vertices.length,'逐顶点权重数不符');
        s.vertexWeights.forEach(w=>checkWeights(w,boneIds));
      }
    } else check(s.vertexWeights==null,'逐顶点权重需要网格');
    if (s.weights!=null) checkWeights(s.weights,boneIds);
    check(s.mesh||s.weights,'蒙皮需要网格或骨骼');
  }
  let rest;
  const getRest=()=>rest??=restBoneFrames(bones);
  for (const c of rig.constraints??[]) checkConstraint(c,boneIds,byId,rig,index,getRest);
  guideOrder(rig.constraints??[],byId);
  for (const f of rig.forms??[]) { requireDrawing(f.target);checkForm(f,rig,skins.find(s=>s.target===f.target)?.mesh?.vertices.length); }
  checkOutlines(rig,index,checkForm);
  checkDeformers(rig,index,requireDrawing,checkForm);
  checkSharedEdges(rig,index,tree);
  const ownBones=new Set(skins.filter(s=>s.weights||s.vertexWeights).map(s=>s.target));
  for (const s of skins.filter(s=>s.vertexWeights||(rig.forms??[]).some(f=>f.target===s.target&&f.keys.some(k=>k.value.offsets)))) {
    function checkChildren(node) {
      for (const child of node.slice(2).filter(Array.isArray)) {
        check(!ownBones.has(child[1].id),'独立骨骼附件请移到非线性网格的同级 '+child[1].id);checkChildren(child);
      }
    }
    checkChildren(index.get(s.target));
  }
  const attachmentTargets=new Set();
  for (const slot of rig.slots??[]) {
    checkTint(slot);
    check(slot.choices&&Object.keys(slot.choices).length&&Object.hasOwn(slot.choices,slot.active),'附件槽缺少有效附件');
    for (const target of Object.values(slot.choices)) {
      requireDrawing(target);check(!attachmentTargets.has(target),'附件对象已在另一个选项中 '+target);attachmentTargets.add(target);
    }
    if(slot.sequence){
      const {frames,fps,mode='loop',reverse=false,index=0}=slot.sequence;
      check(Array.isArray(frames)&&frames.length>0&&frames.every(id=>Object.hasOwn(slot.choices,id))&&
        finite(fps)&&fps>0&&Number.isInteger(index)&&index>=0&&index<frames.length&&typeof reverse==='boolean'&&
        ['loop','once','pingpong'].includes(mode),'序列的帧、速率、模式或起始帧无效 '+slot.id);
      check(slot.parameter==null,'附件序列与参数切换不可同时控制一个插槽');
    }
    if (slot.parameter!=null) {
      check(rig.parameters[slot.parameter]&&Array.isArray(slot.stops)&&slot.stops.length&&strictlyIncreasing(slot.stops.map(s=>s.at)),'附件切换键值无效');
      check(slot.stops.every(s=>finite(s.at)&&s.at>=rig.parameters[slot.parameter].min&&s.at<=rig.parameters[slot.parameter].max&&Object.hasOwn(slot.choices,s.choice)),'附件切换选择无效');
    }
  }
  const groups=new Set();
  for(const rule of rig.composites??[]){
    requireDrawing(rule.target);
    check(!groups.has(rule.target)&&checkComposite(rule,rig),'部件合成的目标、混合模式或透明度无效 '+rule.id);
    groups.add(rule.target);
  }
  checkBlendGroups(rig);checkOutfits(rig);checkPartSwitches(rig);
  checkMeshLinks(rig,index,requireDrawing);checkAttachments(rig,index,requireDrawing);
  const orderSets=new Set();
  for (const o of rig.orders??[]) {
    requireObject(o.parent);check(!orderSets.has(o.parent),'同一绘制父级只能使用一条顺序规则');orderSets.add(o.parent);
    const children=new Set(index.get(o.parent).slice(2).filter(Array.isArray).map(n=>n[1].id));
    if(o.setup!==undefined)check(typeof o.setup==='boolean','绘序初始开关无效');
    check(Array.isArray(o.targets)&&o.targets.length>1&&unique(o.targets)&&o.targets.every(id=>children.has(id)),'局部绘序必须引用同一父级的不同直接子对象');
    const param=rig.parameters[o.parameter];
    if(o.stops!==undefined){
      check(param&&o.range===undefined&&Array.isArray(o.stops)&&o.stops.length,'多段绘序需单独指定参数和切换点');
      check(o.stops.every(s=>finite(s?.at)&&s.at>=param.min&&s.at<=param.max&&validSequence(o.targets,s.targets))&&
        strictlyIncreasing(o.stops.map(s=>s.at)),'绘序切换点须在参数范围内递增，每段须包含所有绘序对象且无重复');
    }else if(o.parameter!==undefined||o.range!==undefined)check(param&&pair(o.range)&&o.range[0]<=o.range[1],'绘序范围无效');
  }
}
