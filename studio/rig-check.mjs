import {layoutGeometry} from './vector-layout-geometry.mjs';
import {aperturePath} from './eye-fit.mjs';
import {closedLidMatrix} from './geometry.mjs';
import {resolveRest,sourceSpaces} from './binding-anchors.mjs';
import {surfaceCameras,projectView} from './projection-stack.mjs';
import {checkCrossings} from './crossing-check.mjs';
import {checkParameterLibrary} from './parameter-library.mjs';
export const bindingTypes={
  bone:{field:'bone'},projection:{field:'projection'},view:{field:'viewControls',key:'id'},viewShape:{field:'viewShapes',key:'id'},surface:{field:'surfaces',key:'id'},
  eye:{field:'eyes',key:'surface'},gaze:{field:'gazes',key:'surface'},strand:{field:'strands',key:'target'},occlusion:{field:'occlusion',key:'id'},
  island:{field:'drawIslands',key:'parent'},crossing:{field:'crossings',key:'id'}
};
export function bindingId(kind,record) {
  if (kind==='occlusion' && !record.id) return record.subject+'/'+record.regionSurface+'/'+record.foregroundSurface;
  return record[bindingTypes[kind].key];
}
const vector=(v,n=2)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
export function validateBindings(model,index) {
  const r=model.rig, params=r.parameters;
  checkParameterLibrary(r);
  checkCrossings(model,index);
  function require(ok,label) {if(!ok) throw Error('绑定无效：'+label);}
  const param=id=>require(Object.hasOwn(params,id),'参数 '+id);
  const object=id=>require(index.has(id),'SVG 对象 '+id);
  function members(ids) {
    require(Array.isArray(ids) && ids.length>0 && new Set(ids).size===ids.length,'成员列表');
    ids.forEach(object);
  }
  const parents=new Map();
  function visit(n,ancestor) {
    if(!Array.isArray(n)) return;
    const id=n[1].id;
    if(id) parents.set(id,ancestor);
    for (const child of n.slice(2)) visit(child,id??ancestor);
  }
  visit(model.source.svg,null);
  const ancestor=(a,b)=>{for(let p=parents.get(b);p;p=parents.get(p)) if(p===a)return true;return false;};
  function disjoint(ids) {
    const set=new Set(ids);
    for(const id of ids) for(let p=parents.get(id);p;p=parents.get(p)) require(!set.has(p),'嵌套成员重复变换 '+id);
  }
  for(const [id,p] of Object.entries(params)) {
    require(Number.isFinite(p.min)&&Number.isFinite(p.max)&&p.min<p.max,'参数范围 '+id);
    if(p.default!==undefined) require(Number.isFinite(p.default)&&p.default>=p.min&&p.default<=p.max,'参数静止值 '+id);
    require(Number.isFinite(model.pose[id])&&model.pose[id]>=p.min&&model.pose[id]<=p.max,'工程姿态 '+id);
  }
  if(r.bone) {members(r.bone.members);disjoint(r.bone.members);require(vector(r.bone.pivot),'旋转中心');param(r.bone.roll);}
  const cameras=r.viewControls??[];
  require(Array.isArray(cameras)&&cameras.every(v=>typeof v.id==='string'&&v.id.length&&v.id!==projectView)&&new Set(cameras.map(v=>v.id)).size===cameras.length,'命名视角 ID');
  for(const v of [...cameras,...(r.projection?[r.projection]:[])]){require(vector(v.origin)&&Number.isFinite(v.focal)&&v.focal>0,'投影焦点或原点');param(v.yaw);param(v.pitch);}
  const surfaces=new Map(),owner=new Map();
  for(const s of r.surfaces) {
    const views=surfaceCameras(r,s);require(!surfaces.has(s.id),'表面 ID '+s.id);surfaces.set(s.id,s);
    require(vector(s.center)&&vector(s.slope)&&Number.isFinite(s.depth)&&views.every(v=>Math.abs(s.depth)<v.focal/2),'表面 '+s.id);
    members(s.targets);disjoint(s.targets);
    for(const id of s.targets){require(!owner.has(id),'多重表面 '+id);owner.set(id,s.id);}
  }
  for(const s of r.surfaces) for(const id of s.targets) {
    let nearest;
    for(let p=parents.get(id);p;p=parents.get(p)) if(owner.has(p)) {nearest=owner.get(p);break;}
    require((s.parent??undefined)===nearest,'表面父级与 SVG 嵌套不符 '+id);
  }
  let spaces;
  const resolved=(kind,s)=>s.anchors?resolveRest(kind,s,index,spaces??=sourceSpaces(model.source.svg)):s;
  const ovals=r.eyes.map(e=>e.aperture).filter(id=>['ellipse','circle'].includes(index.get(id)?.[0]));
  if(ovals.length){
    const {entries}=layoutGeometry(model,index,{ids:ovals,includeHidden:true});
    for(const id of ovals){
      const item=entries.get(id);
      if(!item||item.error)throw Error('眼白 '+id+' '+(item?.error??'无法量测，请先检查上级变换或 CSS 几何'));
    }
  }
  for(const def of r.eyes) {
    param(def.parameter);object(def.aperture);
    require(aperturePath(index.get(def.aperture)) && params[def.parameter].min===0 && params[def.parameter].max===1,'眼白或闭眼范围');
    const all=['white','iris','light','upper','lower','brow'].flatMap(k=>{const ids=def.members[k];require(Array.isArray(ids),'眼睑分组 '+k);ids.forEach(object);return ids;});
    require(new Set(all).size===all.length && def.members.white.includes(def.aperture),'眼部成员归属');
    const s=resolved('eye',def);
    require(s.restUpper?.length>=2 && s.restUpper.every((p,i)=>vector(p)&&(i===0||p[0]>s.restUpper[i-1][0])),'睫毛采样须按横坐标递增；可重新绑定');
    require(s.closedAnchors?.length===3&&s.closedAnchors.every(p=>vector(p,3)),'闭眼锚点');closedLidMatrix(s.closedAnchors);
  }
  const gazeSurfaces=new Set();
  for(const g of r.gazes??[]){
    const eye=r.eyes.find(e=>e.surface===g.surface);
    require(eye?.members.iris.length&&!gazeSurfaces.has(g.surface),'眼球视线须关联一只已绑定瞳孔的眼');
    param(g.x);param(g.y);require(g.x!==g.y&&vector(g.travel)&&g.travel.every(v=>v>=0)&&g.travel.some(v=>v>0),'眼球移动轴与最大局部行程');
    gazeSurfaces.add(g.surface);
  }
  for(const def of r.strands) {
    object(def.target);if(def.owner) {object(def.owner);require(ancestor(def.owner,def.target),'发根归属 '+def.target);}
    const s=resolved('strand',def);
    require(vector(s.root)&&vector(s.tip)&&Math.hypot(s.tip[0]-s.root[0],s.tip[1]-s.root[1])>0&&Number.isFinite(s.yawGain)&&Number.isFinite(s.pitchGain)&&r.projection,'发束 '+s.target);
  }
  for(const s of r.occlusion) {
    object(s.subject);object(s.foreground);param(s.driver);
    require(vector(s.region,4)&&s.region[2]>0&&s.region[3]>0&&[-1,1].includes(s.direction)&&Number.isFinite(s.start)&&Number.isFinite(s.full)&&s.full>s.start,'局部遮挡范围');
    require(surfaces.has(s.foregroundSurface)&&surfaces.get(s.regionSurface)?.targets.every(id=>id===s.subject||ancestor(s.subject,id)),'遮挡表面');
  }
  for(const s of r.drawIslands??[]) {object(s.parent);require(Array.isArray(s.surfaces)&&s.surfaces.every(id=>surfaces.has(id)),'绘制分区');}
}
