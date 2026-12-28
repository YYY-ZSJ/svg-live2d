import {unit} from './geometry.mjs';
import {buildKeyform} from './keyforms.mjs';

const clamp=v=>Math.min(1,Math.max(0,v));
export function blendWeights(members,pose,limit){
  const weights=members.map(m=>(m.parameter?clamp(pose[m.parameter]??0):1)*
    (m.suppress??[]).reduce((v,p)=>v*(1-clamp(pose[p]??0)),1));
  const priorities=members.map(m=>m.priority??0);
  for(const priority of [...new Set(priorities)].sort((a,b)=>b-a)){
    const total=weights.reduce((s,v,i)=>priorities[i]===priority?s+v:s,0);
    if(total>limit)weights.forEach((v,i)=>{if(priorities[i]===priority)weights[i]=v*limit/total;});
    limit=Math.max(0,limit-total);
  }
  return weights;
}

export function checkBlendGroups(rig){
  const seen=new Set(),forms=new Map((rig.forms??[]).map(f=>[f.id,f]));
  for(const group of rig.blendGroups??[]){
    if(!Array.isArray(group.members)||!group.members.length||!Number.isFinite(group.limit??1)||(group.limit??1)<0)throw Error('混合组需要成员和非负限重');
    for(const m of group.members){
      if(!forms.has(m.form)||seen.has(m.form)||!Number.isFinite(m.priority??0))throw Error('混合关键形缺失、重复或优先级无效 '+m.form);
      seen.add(m.form);
      if(!Array.isArray(m.suppress??[]))throw Error('压制参数应为数组');
      for(const p of [...(m.suppress??[]),...m.parameter==null?[]:[m.parameter]]){
        const param=rig.parameters[p];
        if(!param||param.min>0||param.max<1)throw Error('混合权重参数需要覆盖 0–1 '+p);
      }
    }
  }
}

// Each group is a sum of deltas from the same rest shape, never a chain of dependent transforms.
export function bindForms(rig,id,axisCache){
  const groups=new Map(),forms=(rig.forms??[]).filter(f=>f.target===id),result=[];
  for(const g of rig.blendGroups??[])for(const m of g.members)groups.set(m.form,g);
  const done=new Set();
  for(const form of forms){
    const group=groups.get(form.id);
    if(!group){result.push(buildKeyform(form,axisCache));continue;}
    if(done.has(group))continue;
    done.add(group);
    const rows=group.members.map(m=>forms.find(f=>f.id===m.form)).map(f=>f&&buildKeyform(f,axisCache));
    result.push(pose=>{
      const weights=blendWeights(group.members,pose,group.limit??1);
      const matrix=[...unit],offsets=[];
      let opacity=1,visibility=1;
      rows.forEach((sample,i)=>{
        const w=weights[i];if(!sample||w===0)return;
        const f=sample(pose);
        f.matrix.forEach((v,j)=>matrix[j]+=(v-unit[j])*w);
        f.offsets.forEach(([x,y],j)=>{
          const v=offsets[j]??=[0,0];v[0]+=x*w;v[1]+=y*w;
        });
        opacity+=w*(f.opacity-1);visibility+=w*(f.visibility-1);
      });
      return {matrix,offsets,opacity:clamp(opacity),visibility:clamp(visibility)};
    });
  }
  return result;
}
