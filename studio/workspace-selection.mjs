// Selection belongs to the workspace. Picking objects leaves the document undo stack intact.
export function readSelection(model,index) {
  const w=model.workspace??{};
  let ids=w.selection;
  if(!Array.isArray(ids)){
    const preferred=w.selected??model.inspection?.selected;
    const first=index.has(preferred)?preferred:[...index].find(([,node])=>node[0]==='path')?.[0];
    ids=first?[first]:[];
  }
  return {ids:[...new Set(ids.filter(id=>index.has(id)))],point:w.point??model.inspection?.point??0,sequence:w.selectionRevision??0};
}

export function writeSelection(model,index,command) {
  const {ids,point=0,expectSelectionSequence}=command;
  const current=readSelection(model,index);
  if(expectSelectionSequence!==undefined&&expectSelectionSequence!==current.sequence)throw Error('选区版本冲突');
  if(!Array.isArray(ids)||!ids.every(id=>typeof id==='string'&&index.has(id)))throw Error('请选择当前工程内存在的 SVG 对象');
  if(!Number.isSafeInteger(point)||point<0)throw Error('控制点序号无效');
  const unique=[...new Set(ids)];
  const changed=current.point!==point||current.ids.length!==unique.length||unique.some((id,i)=>id!==current.ids[i]);
  const sequence=current.sequence+Number(changed);
  model.workspace={...model.workspace,selection:unique,selected:unique.at(-1)??null,point,selectionRevision:sequence};
  return {ids:unique,point,sequence};
}
