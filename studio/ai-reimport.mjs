import {fields} from './ai-cues.mjs';
import {layerMappings} from './reimport-mapping.mjs';
import {sourceDiff,revisionCommand,meshCoverage} from './source-reimport.mjs';

const pageSize=8,firstRefs=4;
function summary({conflicts,changed,added,automatic,aligned,outlines=[]},cursor){
  const page=rows=>rows.slice(cursor,cursor+pageSize);
  const extraRefs=conflicts.flatMap(r=>r.refs?.slice(firstRefs).map(p=>[r.id,...p])??[]);
  const issues=page(conflicts).map(c=>c.refs?{...c,refs:c.refs.slice(0,firstRefs)}:c);
  const more=[conflicts,extraRefs,changed,added,automatic,aligned,outlines].some(rows=>rows.length>cursor+pageSize);
  return {conflicts:conflicts.length,changed:changed.length,added:added.length,automatic:automatic.length,
    issues,...extraRefs.length&&{extraRefs:page(extraRefs)},layers:page(changed),newIds:page(added),generated:page(automatic),
    ...outlines.length&&{outlines:outlines.length,bindings:page(outlines)},
    ...aligned.length&&{aligned:aligned.length,kept:page(aligned)},
    next:more?cursor+pageSize:undefined};
}

export function checkReimport(model,report,{cursor=0}){
  const issues=meshCoverage(model);
  if(!issues.length)return;
  const end=cursor+pageSize;
  report.coverage={total:issues.length,rows:issues.slice(cursor,end)};
  if(end<issues.length)report.next=end;
}

export function planReimport(model,spec,emit){
  const {from,map='',skip=[],accept=[],keepSpace,refs,cursor=0}=fields(spec,['from','map','skip','accept','keepSpace','refs','cursor'],'reimport');
  const {source,generatedIds}=from??{};
  if(!source?.svg||!Array.isArray(generatedIds))throw Error('reimport.from 需要新 SVG 文件名，网页传 {source,generatedIds}');
  if(typeof map!=='string')throw Error('reimport.map 每行写 新 ID = 原 ID');
  if(!Number.isSafeInteger(cursor)||cursor<0)throw Error('reimport.cursor 是非负整数');
  for(const [name,ids] of Object.entries({skip,accept})){
    if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)
      throw Error('reimport.'+name+' 需要无重复的图层 ID 数组');
  }
  if(skip.some(id=>accept.includes(id)))throw Error('同一层不能同时保留旧版和接受变化');
  const cmd={...revisionCommand(model,source,generatedIds),...layerMappings(map),skip,accept};
  if(keepSpace!==undefined)cmd.keepSpace=keepSpace;
  if(refs!==undefined)cmd.refs=refs;
  const diff=sourceDiff(model,cmd);
  const report=summary(diff,cursor);
  if(diff.conflicts.length){
    const {changed,added,conflicts,automatic,aligned,outlines}=diff;
    throw Object.assign(Error('新原稿有 '+conflicts.length+' 处冲突，未改工程'),{
      at:'reimport',hint:conflicts.some(c=>c.requiresRefs||c.refs)?'map 对应改名。用 find 的 points 核对新稿，再按原绘片 ID 给 refs 写 [旧段号,旧角色,新段号,新角色]。skip 保留旧层，next 续查。':
        'map 对应改名或相邻拆层，skip 保留旧层。重写坐标时用 keepSpace，确认采纳变化时用 accept。用 next 续查。',
      reimport:report,details:{changed,added,conflicts,automatic,aligned,outlines}});
  }
  emit(cmd,'reimport');
  return report;
}
