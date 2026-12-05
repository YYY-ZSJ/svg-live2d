import {at,invert,mul,unit} from './geometry.mjs';
import {element,transform} from './svg-dom.mjs';
import {buildKeyform} from './keyforms.mjs';
import {makeSkeleton,weightedMatrix} from './skeleton.mjs';
import {cageMotion,makeSkinSurface,nearUnit} from './skin-surface.mjs';

const six=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
function sourceSpace(svg) {
  const rootInverse=invert(six(svg.getScreenCTM()));
  return el=>mul(rootInverse,six(el.getScreenCTM()));
}

function bindOrders(rules,get) {
  return rules.map(rule=>{
    const parent=get(rule.parent),targets=rule.targets.map(get);
    const direct=el=>{while(el.parentNode!==parent){el=el.parentNode;if(!el)throw Error('绘制对象已离开父级 '+rule.id);}return el;};
    const original=[...parent.children],rest=[...targets].sort((a,b)=>original.indexOf(direct(a))-original.indexOf(direct(b)));
    let active=false;
    return pose=>{
      const value=pose[rule.parameter],enabled=value>=rule.range[0]&&value<=rule.range[1];
      if (enabled!==active) {
        const desired=(enabled?targets:rest).map(direct);
        if (new Set(desired).size!==desired.length) throw Error('派生绘制组包含多个绘序对象 '+rule.id);
        const positions=[...parent.children].filter(n=>desired.includes(n)).map(n=>{
          const anchor=document.createComment('order');n.before(anchor);return anchor;
        });
        positions.forEach((anchor,i)=>anchor.replaceWith(desired[i]));active=enabled;
      }
      return {id:rule.id,active};
    };
  });
}

function surfaceRecord(id,get,spaces,rig) {
  const node=get(id),root=spaces(node),parent=spaces(node.parentNode),local=mul(invert(parent),root);
  const forms=(rig.forms??[]).filter(f=>f.target===id).map(buildKeyform);
  const skin=(rig.skins??[]).find(s=>s.target===id),wrapper=element('g',{'data-model-object':id});
  return {id,node,root,rootInverse:invert(root),local,localInverse:invert(local),forms,skin,wrapper};
}

function localForms(record,pose) {
  let matrix=unit,opacity=1,visible=true;
  const vertices=record.skin?.mesh?.vertices.map(p=>[...p]);
  for (const sample of record.forms) {
    const f=sample(pose);matrix=mul(f.matrix,matrix);opacity*=f.opacity;visible&&=f.visibility>=0.5;
    vertices?.forEach((p,i)=>{
      const d=f.offsets[i]??[0,0];vertices[i]=at(f.matrix,[p[0]+d[0],p[1]+d[1]]);
    });
  }
  return {matrix,opacity,visible,vertices};
}

function sampleSurface(r,pose,skeleton,ancestor,inheritedSkin) {
  const {matrix,opacity,visible,vertices}=localForms(r,pose),skin=r.skin;
  const rigid=skin?.weights?weightedMatrix(skin.weights,skeleton.delta):null;
  const absolute=rigid??ancestor;
  const toLocal=delta=>mul(r.rootInverse,mul(inheritedSkin?invert(ancestor):unit,mul(delta,r.root)));
  let affine=rigid?mul(toLocal(rigid),matrix):matrix,motion=null,posedVertices;
  if (vertices) {
    const output=vertices.map((p,i)=>{
      const weights=skin.vertexWeights?.[i];
      if (weights) return at(toLocal(weightedMatrix(weights,skeleton.delta)),p);
      return rigid?at(toLocal(rigid),p):p;
    });
    posedVertices=output;motion=cageMotion(skin.mesh,output);affine=motion.affine;
  }
  return {absolute,affine,motion,opacity,visible,posedVertices};
}

function showSurface(r,{affine,motion,opacity,visible},slotVisible,ensureMesh) {
  if (affine) r.tiles?.clear(); else {
    r.tiles??=ensureMesh(r);r.tiles.apply(motion.matrices);
  }
  const current=affine?r.node:r.tiles.holder;
  const m=affine?mul(r.local,mul(affine,r.localInverse)):unit;
  if (nearUnit(m)&&Math.abs(opacity-1)<1e-8&&visible&&slotVisible) {
    if (r.wrapper.parentNode) r.wrapper.replaceWith(current);
    return;
  }
  if (!r.wrapper.parentNode) {current.before(r.wrapper);r.wrapper.append(current);}
  transform(r.wrapper,m);
  if (opacity===1) r.wrapper.removeAttribute('opacity');else r.wrapper.setAttribute('opacity',opacity);
  if (visible&&slotVisible) r.wrapper.removeAttribute('display');else r.wrapper.setAttribute('display','none');
}

export function mountModeling(svg,model) {
  const rig=model.rig,solve=makeSkeleton(rig),get=id=>{
    const node=svg.getElementById(id);if (!node) throw Error('找不到绑定绘图对象 '+id);return node;
  };
  const slots=rig.slots??[],ids=new Set([...(rig.forms??[]).map(f=>f.target),...(rig.skins??[]).map(s=>s.target),...slots.flatMap(s=>Object.values(s.choices))]);
  const records=[];
  if (ids.size) {
    const spaces=sourceSpace(svg);
    for (const id of ids) records.push(surfaceRecord(id,get,spaces,rig));
    const depth=r=>{let n=r.node,d=0;while(n!==svg){d++;n=n.parentNode;}return d;};
    records.sort((a,b)=>depth(a)-depth(b));
    for (const r of records) {
      r.ancestor=records.filter(p=>p!==r&&p.skin?.weights&&p.node.contains(r.node)).at(-1);
    }
  }
  const orders=bindOrders(rig.orders??[],get);
  let defs,nextId=0;
  function ensureMesh(r) {
    if (!defs) {defs=element('defs');svg.prepend(defs);}
    const fresh=()=>{let id;do{id='model-cage-'+(++nextId);}while(svg.getElementById(id));return id;};
    return makeSkinSurface(r.node,r.skin.mesh,r.local,defs,fresh);
  }
  return (pose,{inspectGeometry=false}={})=>{
    const skeleton=solve(pose),absolute=new Map(),slotsActive={},hidden=new Set(),folded={},meshes={};
    for (const slot of slots) {
      const value=pose[slot.parameter],choice=slot.stops?.filter(s=>value>=s.at).at(-1)?.choice??slot.active;
      slotsActive[slot.id]=choice;for (const [key,id] of Object.entries(slot.choices)) if (key!==choice) hidden.add(id);
    }
    for (const r of records) {
      const ancestor=absolute.get(r.ancestor)??unit;
      const result=sampleSurface(r,pose,skeleton,ancestor,Boolean(r.ancestor));absolute.set(r,result.absolute);
      showSurface(r,result,!hidden.has(r.id),ensureMesh);
      if (result.motion) {
        meshes[r.id]={triangles:result.motion.matrices.length,affine:Boolean(result.affine)};
        if (inspectGeometry) meshes[r.id].vertices=result.posedVertices;
        if (result.motion.folds.length) folded[r.id]=result.motion.folds;
      }
    }
    return {bones:Object.fromEntries(skeleton.world),constraintError:skeleton.errors,slots:slotsActive,
      orders:orders.map(f=>f(pose)),meshes,folded};
  };
}
