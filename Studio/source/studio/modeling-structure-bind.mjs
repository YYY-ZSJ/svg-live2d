export const curveIdFor=(part,target)=>'auto-curve/'+part.id+'/'+target;

export function curveProposal(model,part,cmd,boneId,parameter) {
  if(cmd.spine&&part.targets.length!==1)throw Error('人工中线需要对应一个绘制片段，请先局部确认目标');
  const commands=[],gain=cmd.gain??1;
  for(const target of part.targets){
    const skinId=boneId+'/'+target,prior=(model.rig.skins??[]).find(s=>s.id===skinId);
    if(prior)commands.push({op:'skin.remove',id:skinId});
    if(cmd.parentBone)commands.push({op:'skin.set',value:{id:skinId,target,weights:{[cmd.parentBone]:1},evidence:part.status}});
    const value={id:curveIdFor(part,target),target,space:'svg-rest',controls:[{u:0,drivers:[]},
      {u:.5,drivers:[{parameter,gain:gain*.5}]},{u:1,drivers:[{parameter,gain}]}],
      evidence:{part:part.id,status:part.status,spine:cmd.spine?'local-confirmation':'source-data-spine'}};
    if(cmd.spine)value.spine=cmd.spine;
    if(cmd.widths){value.widths=cmd.widths;value.caps=cmd.caps??[0,0];}
    commands.push({op:cmd.spine?'curve.set':'curve.fromSpine',value,fit:!cmd.widths});
  }
  if((model.rig.bones??[]).some(b=>b.id===boneId))commands.push({op:'skeleton.remove',id:boneId});
  return commands;
}
