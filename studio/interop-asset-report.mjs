const pageBytes=3072;
function short(value){
  if(typeof value!=='string')return value;
  const head=value.slice(0,128).replace(/[\u0000-\u001f]/g,' ');
  return value.length>128?head+'…':head;
}
export function compact(row){
  return Object.fromEntries(Object.entries(row).filter(([,v])=>['string','number','boolean'].includes(typeof v)).map(([k,v])=>[k,short(v)]));
}

export function page(topic,records,[filter='',size=5,start=0,...extra]=[]){
  const limit=Number(size),offset=Number(start),match=filter==='-'?'':String(filter).toLowerCase();
  if(extra.length||!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>20)
    throw Error('查询格式为 主题 [关键词或 - [条数 1 至 20 [起点 0 起]]]');
  const rows=[];
  let bytes=0,matched=0;
  for(const row of records){
    if(match&&!Object.values(row).some(v=>typeof v!=='object'&&String(v??'').toLowerCase().includes(match)))continue;
    if(matched++<offset||rows.length===limit||bytes>=pageBytes)continue;
    const item=compact(row);
    bytes+=Buffer.byteLength(JSON.stringify(item))+1;
    if(bytes<=pageBytes||!rows.length)rows.push(item);
  }
  const next=offset+rows.length;
  return {topic,matched,offset,rows,...next<matched&&{next}};
}

function* sections(report){
  yield ['',report];
  for(const key of ['display','physics','pose'])if(report[key])yield [key,report[key]];
  if(Array.isArray(report.clips))for(const clip of report.clips)yield [clip.file??clip.id,clip];
}
function* issues(report){
  for(const [at,part] of sections(report)){
    for(const item of part.losses??[])yield {at:at||undefined,issue:item};
    for(const item of part.external??[])yield {file:item.file,issue:'仅登记引用 '+item.role};
  }
}
function* mappings(report){
  for(const [at,part] of sections(report)){
    const clip=at||undefined;
    for(const [id,target] of Object.entries(part.bindings??{}))yield {clip,id,target};
    for(const id of part.requiresRanges??[])yield {clip,id,issue:'需提供参数范围'};
    for(const id of part.unbound??[])yield {clip,id,issue:'需绑定绘片'};
    for(const [id,target] of Object.entries(part.targets??{}))yield {clip,id,target};
    for(const item of part.mappings??[])yield {clip,id:item.id,target:item.name,mode:item.mode,gain:item.gain,origin:item.origin,
      other:item.other,effect:item.effect,fromEffect:item.fromEffect,otherEffect:item.otherEffect,otherFromEffect:item.otherFromEffect};
  }
}

export function briefReport(report,[topic,...filter]=[]){
  if(topic==='issues')return page(topic,issues(report),filter);
  if(topic==='params')return page(topic,mappings(report),filter);
  if(topic)throw Error('预检查询可选 params 或 issues');
  const preview=page('issues',issues(report),['-',2]);
  const counts=compact(report);
  for(const k of ['clips','tracks','created','requiresRanges','skipped','groups','chains','external'])
    if(Array.isArray(report[k]))counts[k]=report[k].length;
  if(report.sequences?.frames!=null)counts.sequenceFrames=report.sequences.frames;
  if(report.bake)counts.bake=compact(report.bake);
  if(Array.isArray(report.independentEffects))counts.split=report.independentEffects.slice(0,2).map(short);
  return {...counts,issues:preview.matched,...preview.matched>0&&{first:preview.rows}};
}
