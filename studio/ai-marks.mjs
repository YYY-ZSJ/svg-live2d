import {fields} from './ai-cues.mjs';
import {surfaceKinds} from './paint-witness.mjs';

// Keep a single connected component per command. Multi-point reports can
// otherwise repeat the complete image evidence once for every annotation.
export function planMarks(input,emit){
  const {report,items}=fields(input,['report','items'],'marks');
  if(!Array.isArray(report?.samples)||!Array.isArray(report.islands))
    throw Error('marks.report 需要 pick --report 保存的原画采样');
  if(!Array.isArray(items)||!items.length)throw Error('marks.items 需要若干 [序号,材质,判断依据]');
  const used=new Set();
  for(const [i,row] of items.entries()){
    const at='marks.items['+i+']';
    function reject(message){throw Object.assign(Error(message),{at});}
    if(!Array.isArray(row)||row.length!==3)reject('需要 [序号,材质,判断依据]');
    const [index,kind,note]=row;
    const sample=report.samples[index],island=report.islands[sample?.island];
    if(!Number.isSafeInteger(index)||!sample||!island)reject('需要有明确可见绘片的采样序号，从 0 开始');
    if(!surfaceKinds.includes(kind)&&kind!=='background')reject('可用材质 '+[...surfaceKinds,'background'].join(' '));
    if(typeof note!=='string'||!note.trim())reject('请说明原图上判断材料的依据');
    const key=JSON.stringify([sample.target,sample.pixel]);
    if(used.has(key))reject('同一个原稿像素只能标记一次');
    used.add(key);
    const value={...report,samples:[{...sample,island:0}],islands:[island]};
    emit({op:'structure.paintWitness',kind,note:'AI · '+note.trim(),value},at);
  }
}
