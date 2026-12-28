import {partSpace,axisMapping} from './template-space.mjs';
import {findOutline} from './outline-edit.mjs';
import {checkOutlines} from './outline-forms.mjs';
import {checkForm} from './modeling-check.mjs';

// Local artwork bounds travel with the selected forms. The template never embeds artwork or history.
export function captureForms(model,ids,measure,outlineIds=[]){
  const forms=(model.rig.forms??[]).filter(f=>ids.includes(f.id));
  const outlines=(model.rig.outlines??[]).filter(f=>outlineIds.includes(f.id));
  const selected=[...forms,...outlines];
  if(!selected.length)throw Error('请先选择关键形或轮廓键');
  const bounds=Object.fromEntries([...new Set(selected.map(f=>f.target))].map(id=>[id,measure(id)]));
  const names=new Set(selected.flatMap(f=>f.axes.map(a=>a.parameter)));
  const parameters=Object.fromEntries([...names].map(name=>[name,model.rig.parameters[name]]));
  const targets=new Set(forms.filter(f=>f.keys.some(k=>k.value.offsets)).map(f=>f.target));
  const meshes=Object.fromEntries((model.rig.skins??[]).filter(s=>targets.has(s.target)).map(s=>[s.target,s.mesh]));
  return structuredClone({format:'svg-live2d.forms',version:1,forms,...outlines.length&&{outlines},bounds,parameters,meshes});
}

function adapt(form,target,{vector,mirror},mapAxis,offsets){
  const axes=form.axes.map((a,i)=>({...a,parameter:mapAxis[i].name,keys:a.keys.map(mapAxis[i].convert),
    ...(a.influence?{influence:a.influence.map(mapAxis[i].convert)}:{})}));
  const keys=form.keys.map(k=>{
    const value={...k.value};
    if(value.offsets)value.offsets=offsets(value.offsets);
    if(value.move)value.move=vector(value.move);
    if(mirror&&value.angle)value.angle=-value.angle;
    return {...k,at:k.at.map((value,i)=>mapAxis[i].convert(value)),value};
  });
  return {...form,target,axes,keys,...(form.arc?{arc:vector(form.arc)}:{})};
}

function checkOutlineTarget(form,target,index,template,rig,mapping){
  // Verify the source addresses against the destination path before mapping any vectors.
  checkOutlines({parameters:template.parameters,outlines:[{...form,target}]},index,checkForm);
  if(mapping.length===1&&findOutline(rig,target,mapping[0].name))
    throw Error(target+' 已有同轴轮廓键 '+mapping[0].name+'，请保留手修或另选参数');
  const rest=p=>p.default??Math.max(p.min,Math.min(0,p.max));
  for(const [i,m] of mapping.entries()){
    const src=template.parameters[form.axes[i].parameter],dst=rig.parameters[m.name];
    const delta=m.convert(rest(src))-rest(dst);
    if(Math.abs(delta)>4*Number.EPSILON*(dst.max-dst.min))
      throw Error(m.name+' 的默认值与源轮廓键不对应，请映射到相同静止比例的参数');
  }
}

export function importForms(model,index,template,measure,{parts={},parameters={},mirror=false,prefix='copy-',maxDistance=0}={}){
  if(template?.format!=='svg-live2d.forms'||template.version!==1||!Array.isArray(template.forms)||
    !Array.isArray(template.outlines??[]))throw Error('需要版本 1 关键形模板');
  const commands=[],skipped=[],notes=[],rig={...model.rig,outlines:[...model.rig.outlines??[]]};
  function transfer(form,used,outline){
    const id=prefix+form.id,target=parts[form.target]??form.target;
    if(!index.has(target))throw Error('缺少部件 '+target);
    if(used.has(id))throw Error((outline?'轮廓键':'关键形')+' ID 冲突 '+id+'，请修改 prefix');
    const mapping=form.axes.map(a=>axisMapping(template.parameters,model.rig,parameters,a.parameter));
    if(mapping.includes(null))throw Error('未匹配参数 '+form.axes[mapping.indexOf(null)].parameter);
    if(outline)checkOutlineTarget(form,target,index,template,rig,mapping);
    const space=partSpace(template.bounds[form.target],measure(target),mirror);
    let offsets;
    if(outline)offsets=points=>points.map(space.vector);
    else if(form.keys.some(k=>k.value.offsets)){
      const src=template.meshes?.[form.target],dest=rig.skins?.find(s=>s.target===target)?.mesh;
      const material=space.material(src,dest,maxDistance);
      offsets=material.offsets;
      notes.push(form.id+' → '+target+'　'+src.vertices.length+' → '+dest.vertices.length+' 个顶点，外投 '+material.outside);
    }
    const value={...adapt(form,target,space,mapping,offsets),id};
    if(outline){
      checkForm(value,rig,value.refs.length);
      rig.outlines.push(value);
      notes.push(form.id+' → '+target+'　'+value.refs.length+' 个轮廓点');
    }else value.pivot=space.point(form.pivot??[0,0]);
    commands.push({op:outline?'outline.set':'form.set',value});used.add(id);
  }
  for(const kind of ['forms','outlines']){
    const used=new Set((rig[kind]??[]).map(f=>f.id));
    for(const form of template[kind]??[]){
      try{transfer(form,used,kind==='outlines');}
      catch(e){skipped.push(form.id+'　'+e.message);}
    }
  }
  return {command:{op:'batch',commands,expectRevision:model.revision},skipped,notes};
}
