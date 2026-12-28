import {at,invert} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';
import {makeDeformers} from './modeling-deformers.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {bindForms} from './blend-forms.mjs';
import {curveMesh,localForms} from './surface-plan.mjs';
import {makeCurveRig} from './skin-curve.mjs';
import {makeCurveSheets} from './skin-curve-sheet.mjs';

function insideBranch(items,d,root){
  for(let p=d;p;p=items.get(p.parent))if(p.id===root)return true;
  return false;
}

function coverageCases(rig,members,root,targets,pose){
  const cases=[{pose,values:{}}],seen=new Set();
  function add(values){
    const changes=Object.entries(values).filter(([key,value])=>pose[key]!==value).sort(([a],[b])=>a.localeCompare(b));
    const key=JSON.stringify(changes);
    if(!changes.length||seen.has(key))return;
    seen.add(key);cases.push({pose:{...pose,...values},values:Object.fromEntries(changes)});
  }
  function keys(item,extra={}){
    for(const key of item.keys)add({...extra,...Object.fromEntries(item.axes.map((a,i)=>[a.parameter,key.at[i]]))});
  }
  for(const m of members)if(m.id!==root)keys(m);
  const blends=new Map(rig.blendGroups?.flatMap(g=>g.members.map(m=>[m.form,m])));
  for(const f of rig.forms??[])if(targets.has(f.target)){
    const member=blends.get(f.id),extra={};
    if(member?.parameter)extra[member.parameter]=1;
    for(const name of member?.suppress??[])extra[name]=0;
    keys(f,extra);
  }
  const curves=new Map(rig.curves?.map(c=>[c.id,c]));
  for(const curve of curves.values())if(targets.has(curve.target)){
    for(let c=curve;c;c=curves.get(c.parent?.id))for(const control of c.controls){
      for(const {parameter} of control.drivers??[]){
        const {min,max}=rig.parameters[parameter];add({[parameter]:min});add({[parameter]:max});
      }
    }
  }
  return cases;
}

function coverageProbes(model,members,root,group,curves){
  const {rig}=model,spaces=sourceSpaces(model.source.svg),sheets=makeCurveSheets(curves.items);
  const curveByTarget=new Map([...curves.items.values()].map(c=>[c.source.target,c]));
  const probes=[];
  for(const member of members){
    if(member.id!==root&&member.kind==='warp'){
      const {bounds,cols,rows}=member.grid,frame=group.rest.get(member.id);
      const points=regularCage(...bounds,cols,rows).vertices.map(p=>at(frame,p));
      probes.push({id:member.id,target:member.id,sample:()=>({vertices:points})});
    }
    for(const target of member.targets){
      const skin=rig.skins?.find(s=>s.target===target),sheet=sheets.get(target),curve=curveByTarget.get(target);
      const matrix=spaces.get(target).local;
      const record={rootInverse:invert(matrix),forms:bindForms(rig,target),rest:skin?.mesh?.vertices};
      const surface=sheet?.mesh??curve?.mesh,mesh=surface?curveMesh(record,surface):skin?.mesh;
      probes.push({id:member.id,target,mesh,toLocal:record.rootInverse,sample:(p,frame)=>{
        const points=sheet?.posed(frame)??frame.get(curve?.id)?.vertices;
        const {vertices,opacity,visible}=localForms(record,p,points);
        return {vertices:vertices.map(q=>at(matrix,q)),opacity,visible};
      }});
    }
  }
  return probes;
}

export function warpCoverage(model,d,pose=model.pose){
  const {rig}=model,group=makeDeformers(rig),items=new Map(rig.deformers.map(v=>[v.id,v]));
  const members=rig.deformers.filter(v=>insideBranch(items,v,d.id)),targets=new Set(members.flatMap(m=>m.targets));
  const cases=coverageCases(rig,members,d.id,targets,pose);
  const curves=makeCurveRig(rig.curves?.some(c=>targets.has(c.target))?rig:{});
  const probes=coverageProbes(model,members,d.id,group,curves);
  const [x,y,w,h]=d.grid.bounds,dx=w/d.grid.cols,dy=h/d.grid.rows;
  const grow={left:0,right:0,top:0,bottom:0},outside=[],current=[],materials=[];
  for(const [index,{pose:sample,values}] of cases.entries()){
    const controls=group.solve(sample,d.id),frame=curves.solve(sample);
    for(const {id,target,mesh,toLocal,sample:read} of probes){
      const {vertices,opacity,visible}=read(sample,frame);
      const points=vertices.map(controls.get(id).project);
      if(!index&&mesh)materials.push({target,mesh,toLocal,points,opacity,visible});
      for(const point of points){
        const [u,v]=point;
        if(!index)current.push(point);
        const margins={left:(x-u)/dx,right:(u-x-w)/dx,top:(y-v)/dy,bottom:(v-y-h)/dy};
        if(Object.values(margins).every(n=>n<1e-7))continue;
        outside.push({id,target,point,sample:index,values});
        for(const [key,n] of Object.entries(margins))grow[key]=Math.max(grow[key],Math.ceil(n-1e-7));
      }
    }
  }
  return {outside,current,materials,grow,count:cases.length};
}
