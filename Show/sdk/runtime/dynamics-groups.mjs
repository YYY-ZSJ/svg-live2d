const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const centerOf=(p,i)=>i.center??p.default??Math.max(p.min,Math.min(0,p.max));

export function checkPhysicsGroup(g,parameters){
  if(typeof g.label!=='string'||!g.label.trim()||typeof g.enabled!=='boolean'||!unit(g.strength))throw Error('物理组需要名称、启用状态和 0 至 1 的强度');
  if(g.strengthParameter!=null){
    const p=parameters[g.strengthParameter];
    if(!p||p.min<0||p.max>1)throw Error('组强度参数范围必须在 0 至 1 以内');
  }
  if(!Array.isArray(g.inputs)||!g.inputs.length)throw Error('物理组至少需要一路输入');
  const ids=new Set();
  for(const i of g.inputs){
    const p=i&&Object.hasOwn(parameters,i.parameter)?parameters[i.parameter]:null;
    if(!p||ids.has(i.parameter)||!Number.isFinite(i.gain))throw Error('物理组输入参数缺失、重复或增益无效');
    const center=centerOf(p,i);
    if(!Number.isFinite(center)||center<p.min||center>p.max||i.normalized!==undefined&&typeof i.normalized!=='boolean')throw Error('物理组输入中心或归一化设置无效');
    ids.add(i.parameter);
  }
}

export function bindPhysicsInput(rig,s){
  const group=s.group==null?null:rig.physicsGroups.find(g=>g.id===s.group);
  const inputs=(group?.inputs??[]).map(i=>{const p=rig.parameters[i.parameter];return {...i,center:centerOf(p,i),min:p.min,max:p.max};});
  return {
    drive(pose){
      let total=s.driver==null?0:pose[s.driver];
      for(const i of inputs){
        const delta=pose[i.parameter]-i.center,extent=delta<0?i.center-i.min:i.max-i.center;
        total+=i.gain*(i.normalized&&extent>0?delta/extent:delta);
      }
      return total;
    },
    weight(pose){
      if(group&&!group.enabled)return 0;
      return (s.weight??1)*(group?.strength??1)*(group?.strengthParameter?pose[group.strengthParameter]:1);
    }
  };
}
