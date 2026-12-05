export function timelineOwner(model,clip) {
  if(clip==null||clip==='')return {owner:model.animation,path:['animation']};
  const index=model.animation.clips?.findIndex(c=>c.id===clip)??-1;
  if(index<0)throw Error('目标片段不存在');
  return {owner:model.animation.clips[index],path:['animation','clips',index]};
}
