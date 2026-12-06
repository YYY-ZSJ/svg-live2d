// Selection belongs to the workspace. Picking objects leaves the document undo stack intact.
function validClip(index,source,value){
  if(!value||typeof value.owner!=='string'||typeof value.member!=='string'||!index.has(value.owner)||index.get(source)?.[0]!=='path')return false;
  const node=index.get(value.member),ref=node?.[1]?.href??node?.[1]?.['xlink:href'];
  return (node?.[0]==='path'&&value.member===source||node?.[0]==='use'&&ref==='#'+source)&&
    [...index.values()].some(n=>n[0]==='clipPath'&&n.slice(2).some(c=>c?.[1]?.id===value.member));
}
export function readSelection(model,index) {
  const w=model.workspace??{};
  let ids=w.selection;
  if(!Array.isArray(ids)){
    const preferred=w.selected??model.inspection?.selected;
    const first=index.has(preferred)?preferred:[...index].find(([,node])=>node[0]==='path')?.[0];
    ids=first?[first]:[];
  }
  const result={ids:[...new Set(ids.filter(id=>index.has(id)))],point:w.point??model.inspection?.point??0,sequence:w.selectionRevision??0};
  if(result.ids.length===1&&validClip(index,result.ids[0],w.clipInstance))result.clipInstance={...w.clipInstance};
  return result;
}

export function writeSelection(model,index,command) {
  const {ids,point=0,expectSelectionSequence}=command;
  const current=readSelection(model,index);
  if(expectSelectionSequence!==undefined&&expectSelectionSequence!==current.sequence)throw Error('选区版本冲突');
  if(!Array.isArray(ids)||!ids.every(id=>typeof id==='string'&&index.has(id)))throw Error('请选择当前工程内存在的 SVG 对象');
  if(!Number.isSafeInteger(point)||point<0)throw Error('控制点序号无效');
  const unique=[...new Set(ids)];
  const sameIds=current.ids.length===unique.length&&unique.every((id,i)=>id===current.ids[i]);
  const picked=command.clipInstance===undefined?(sameIds?current.clipInstance:null):command.clipInstance;
  if(picked!=null&&(unique.length!==1||!validClip(index,unique[0],picked)))throw Error('裁剪实例需要一个着色对象、对应的剪裁成员和源路径');
  const clip=picked?{owner:picked.owner,member:picked.member}:null;
  const changed=current.point!==point||!sameIds||current.clipInstance?.owner!==clip?.owner||current.clipInstance?.member!==clip?.member;
  const sequence=current.sequence+Number(changed);
  model.workspace={...model.workspace,selection:unique,selected:unique.at(-1)??null,point,selectionRevision:sequence};
  if(clip)model.workspace.clipInstance=clip;else delete model.workspace.clipInstance;
  return {ids:unique,point,sequence,...clip&&{clipInstance:clip}};
}
