import {at,invert,mul,unit} from './geometry.mjs';
import {element} from './svg-dom.mjs';
import {buildKeyform} from './keyforms.mjs';
import {makeSkeleton,weightedMatrix} from './skeleton.mjs';
import {cageMotion,makeSkinSurface,nearUnit} from './skin-surface.mjs';
import {selectorAppearance,authoredInstances,drawVisibility} from './skin-appearance.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';
import {makeCurveRig,curveEdge,matchEdge} from './skin-curve.mjs';
import {bindPathGuides} from './skeleton-path-dom.mjs';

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

function surfaceRecord(id,get,spaces,rig,svg,instances) {
  const node=get(id),root=spaces(node),parent=spaces(node.parentNode),local=mul(invert(parent),root);
  const forms=(rig.forms??[]).filter(f=>f.target===id).map(buildKeyform);
  const skin=(rig.skins??[]).find(s=>s.target===id);
  return {id,node,root,rootInverse:invert(root),local,forms,skin,spring:null,
    direct:bindSpringTransform(node),visibility:drawVisibility(node),instances:instances.get(id)??[],
    appearance:skin?.mesh?selectorAppearance(svg,node):null};
}

function localForms(record,pose,curveVertices) {
  let matrix=unit,opacity=1,visible=true;
  const vertices=curveVertices?.map(p=>at(record.rootInverse,p))??record.skin?.mesh?.vertices.map(p=>[...p]);
  for (const sample of record.forms) {
    const f=sample(pose);matrix=mul(f.matrix,matrix);opacity*=f.opacity;visible&&=f.visibility>=0.5;
    vertices?.forEach((p,i)=>{
      const d=f.offsets[i]??[0,0];vertices[i]=at(f.matrix,[p[0]+d[0],p[1]+d[1]]);
    });
  }
  if (record.spring) {
    matrix=mul(record.spring,matrix);
    vertices?.forEach((p,i)=>{vertices[i]=at(record.spring,p);});
  }
  return {matrix,opacity,visible,vertices};
}

function sampleSurface(r,pose,skeleton,ancestor,inheritedSkin,curveVertices,weldTo) {
  const {matrix,opacity,visible,vertices}=localForms(r,pose,curveVertices),skin=r.skin;
  const rigid=skin?.weights?weightedMatrix(skin.weights,skeleton.delta):null;
  const absolute=rigid??ancestor;
  const toLocal=delta=>mul(r.rootInverse,mul(inheritedSkin?invert(ancestor):unit,mul(delta,r.root)));
  let affine=rigid?mul(toLocal(rigid),matrix):matrix,motion=null,posedVertices;
  if (vertices) {
    let output=vertices.map((p,i)=>{
      const weights=skin.vertexWeights?.[i];
      if (weights) return at(toLocal(weightedMatrix(weights,skeleton.delta)),p);
      return rigid?at(toLocal(rigid),p):p;
    });
    if(weldTo){
      const weld=matchEdge(output.slice(0,2),weldTo);
      output=output.map(p=>at(weld,p));
    }
    posedVertices=output;motion=cageMotion(skin.mesh,output);affine=motion.affine;
  }
  return {absolute,affine,motion,opacity,visible,posedVertices};
}

function showSurface(r,{affine,motion,opacity,visible,posedVertices},slot,ensureMesh) {
  if (affine) {
    r.tiles?.clear();r.direct(nearUnit(affine)?null:affine);
  } else {
    r.direct(null);
    r.tiles??=ensureMesh(r);r.tiles.apply(motion.matrices,posedVertices);
  }
  r.visibility(opacity,visible,slot);
}

export function mountModeling(svg,model) {
  const rig=model.rig,curves=makeCurveRig(rig),get=id=>{
    const node=svg.getElementById(id);if (!node) throw Error('找不到绑定绘图对象 '+id);return node;
  };
  const slots=rig.slots??[],ids=new Set([...(rig.forms??[]).map(f=>f.target),...(rig.skins??[]).map(s=>s.target),
    ...(rig.curves??[]).map(c=>c.target),...slots.flatMap(s=>Object.values(s.choices))]);
  const records=[];
  if (ids.size) {
    const spaces=sourceSpace(svg),instances=authoredInstances(svg);
    for (const id of ids) records.push(surfaceRecord(id,get,spaces,rig,svg,instances));
    const byId=new Map(records.map(r=>[r.id,r]));
    for (const c of curves.items.values()){
      const r=byId.get(c.source.target);
      r.curve=c;
      r.skin={...r.skin,mesh:{vertices:c.mesh.vertices.map(p=>at(r.rootInverse,p)),triangles:c.mesh.triangles}};
      r.appearance??=selectorAppearance(svg,r.node);
      if(c.source.parent)r.curveParent=byId.get(curves.items.get(c.source.parent.id).source.target);
    }
    const depth=r=>{let n=r.node,d=0;while(n!==svg){d++;n=n.parentNode;}return d;};
    records.sort((a,b)=>depth(a)-depth(b));
    for (const r of records) {
      r.ancestor=records.filter(p=>p!==r&&p.skin?.weights&&p.node.contains(r.node)).at(-1);
    }
    const sorted=[],done=new Set(),pending=new Set();
    function first(r){
      if(!r||done.has(r))return;if(pending.has(r))throw Error('发束和绘制祖先形成循环');
      pending.add(r);
      first(r.ancestor);first(r.curveParent);
      pending.delete(r);done.add(r);sorted.push(r);
    }
    records.forEach(first);records.splice(0,records.length,...sorted);
  }
  const guides=bindPathGuides(svg,records,rig.constraints??[]),solve=makeSkeleton(rig,guides.resolve);
  const orders=bindOrders(rig.orders??[],get);
  let defs,nextId=0;
  function ensureMesh(r) {
    if (!defs) {defs=element('defs');svg.prepend(defs);}
    const fresh=()=>{let id;do{id='model-cage-'+(++nextId);}while(svg.getElementById(id));return id;};
    return makeSkinSurface(r.node,r.skin.mesh,r.local,defs,fresh,r.appearance,r.instances);
  }
  function draw(pose,{inspectGeometry=false}={}) {
    guides.reset();
    const skeleton=solve(pose),curvePose=curves.solve(pose),screens=new Map(),absolute=new Map(),slotsActive={},choices=new Map(),folded={},meshes={},seams={};
    const toSvg=inspectGeometry?invert(six(svg.getScreenCTM())):null;
    for (const slot of slots) {
      const value=pose[slot.parameter],choice=slot.stops?.filter(s=>value>=s.at).at(-1)?.choice??slot.active;
      slotsActive[slot.id]=choice;for (const [key,id] of Object.entries(slot.choices)) choices.set(id,key===choice);
    }
    for (const r of records) {
      const ancestor=absolute.get(r.ancestor)??unit;
      const base=r.curve?mul(six((r.tiles?.holder.parentElement??r.node.parentElement).getScreenCTM()),r.local):null;
      const edge=r.curveParent?curveEdge(screens.get(r.curveParent),r.curve.station,r.curve.source.parent.span):null;
      const weld=edge?.map(p=>at(invert(base),p));
      const result=sampleSurface(r,pose,skeleton,ancestor,Boolean(r.ancestor),curvePose.get(r.curve?.id)?.vertices,weld);
      absolute.set(r,result.absolute);
      showSurface(r,result,choices.get(r.id),ensureMesh);
      if (result.motion) {
        meshes[r.id]={triangles:result.motion.matrices.length,affine:Boolean(result.affine)};
        if (inspectGeometry) {
          const {vertices:source,triangles}=r.skin.mesh;
          const screen=result.affine?six(r.node.getScreenCTM()):mul(six(r.tiles.holder.parentElement.getScreenCTM()),r.local);
          const rootSpace=mul(toSvg,screen),points=result.affine?source:result.posedVertices;
          meshes[r.id].vertices=result.posedVertices;
          meshes[r.id].surfaceMap={source,triangles,svg:points.map(p=>at(rootSpace,p))};
        }
        if (result.motion.folds.length) folded[r.id]=result.motion.folds;
      }
      if(r.curve){
        const seen=result.posedVertices.map(p=>at(base,p));screens.set(r,seen);
        if(edge)seams[r.curve.id]=Math.max(...edge.map((p,i)=>Math.hypot(seen[i][0]-p[0],seen[i][1]-p[1])));
      }
    }
    return {bones:Object.fromEntries(skeleton.world),constraintError:skeleton.errors,ik:skeleton.ik,paths:skeleton.paths,slots:slotsActive,
      orders:orders.map(f=>f(pose)),meshes,folded,seams};
  }
  draw.bindPhysics=id=>{
    const r=records.find(s=>s.id===id);
    return r?matrix=>{r.spring=matrix;}:null;
  };
  return draw;
}
