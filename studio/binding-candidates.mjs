import {indexTree} from './document-read.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {partCandidates,relatedBindings,surfaceBindings} from './structure-inspection.mjs';

const short=(prefix,index)=>prefix+(index+1);
const rounded=values=>values?.map(n=>Math.round(n*100)/100);
const coords=points=>points?.flatMap(p=>rounded(p));
const targetTypes=new Set(['skin','form','curve','meshLink','deformer','surface','ink','bone','eye']);

function boundTargets(model,index){
  const bindings=new Map();
  for(const {type,id,targets} of relatedBindings(model,index)){
    if(targetTypes.has(type))for(const target of targets)bindings.set(target,{type,id,target});
  }
  function walk(node,inherited){
    if(!Array.isArray(node))return;
    const id=node[1].id,binding=bindings.get(id)??inherited;
    if(id&&binding)bindings.set(id,binding);
    for(let i=2;i<node.length;i++)walk(node[i],binding);
  }
  walk(model.source.svg);
  return bindings;
}

export function bindingCatalog(model,fingerprint,marks,report){
  const s=model.structure,parts=s?.parts??[],links=s?.connections??[];
  const partIds=new Map(parts.map((p,i)=>[p.id,short('p',i)]));
  const strokes=(s?.sourceStrokes??[]).flatMap(record=>record.strokes.map(stroke=>({record,stroke})));
  const index=indexTree(model.source.svg),bindings=boundTargets(model,index);
  const byId=new Map(parts.map(p=>[p.id,p]));
  const activeLinks=report?.connections?new Set(report.connections.map(c=>c.id)):null;
  const active=(kind,item)=>kind==='l'&&activeLinks?activeLinks.has(item.id):
    kind==='s'&&report?.strokes?item.record.id===report.id:true;
  return {model,index,fingerprint,parts,byId,partIds,links,strokes,bindings,active,
    choices:part=>partCandidates(part,s,fingerprint,marks)};
}

function partRows({parts,partIds,bindings,choices}){
  return parts.map((p,i)=>{
    const owner=partIds.get(p.owner)??p.owner??null,bound=p.targets.some(t=>bindings.has(t));
    const options=choices(p),state=options[0].sourceState;
    return {ref:short('p',i),id:p.id,source:state,kind:p.kind,owner,ownerId:p.owner,status:p.status,bounds:p.bounds,bound,targets:p.targets,
      row:[p.id,p.kind,owner,p.status,state,+bound,rounded(p.bounds)],
      detail:()=>({targets:p.targets,bindings:bound?[...new Set(p.targets.map(t=>bindings.get(t)).filter(Boolean))]:undefined,choices:options.map(c=>[c.id,c.value.kind,c.sourceState,c.origin,
        c.displayAxis?coords([c.displayAxis.root,c.displayAxis.tip]):null])})};
  });
}

function linkRows({model,links,byId,partIds,bindings,fingerprint}){
  const s=model.structure;
  return links.map((c,i)=>{
    const pair=[c.part,c.owner],refs=pair.map(id=>partIds.get(id)??null);
    const targets=pair.flatMap(id=>byId.get(id)?.targets??[]);
    const bound=targets.some(t=>bindings.has(t)),foreground=s.hairTracks?.nativePairScopes?.[c.nativePairScope]?.foreground;
    const points=c.cubic?.length?[c.cubic[0],c.cubic.at(-1)]:c.position?[c.position]:[];
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const bounds=points.length?[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]:null;
    const stale=(c.review?.sourceFingerprint??s.sourceFingerprint)!==fingerprint||c.currentInference==='not-reproduced';
    return {ref:short('l',i),id:c.id,source:stale?'stale':'current',kind:c.type,owner:refs[1],ownerId:c.owner,foreground,hypothesis:c.hypothesis,status:c.status,bounds,bound,targets,
      row:[...refs,c.type,c.hypothesis??null,c.status,stale?'stale':'current',+bound,foreground??null,coords(points)],
      detail:()=>({ends:pair,fronts:c.possibleForegrounds,witnesses:c.outlineWitnesses?.length??0})};
  });
}

function strokeRows({model,index,strokes,bindings,fingerprint}){
  const {entries}=layoutGeometry(model,index,{ids:strokes.map(({stroke})=>stroke.target)});
  return strokes.map(({record,stroke},i)=>{
    const id=stroke.target,owner=record.foreground,bounds=entries.get(id)?.bounds,bound=bindings.has(id);
    const n=stroke.subpaths.reduce((count,p)=>count+(p.spans?.length??0),0);
    const status=record.sourceFingerprint!==fingerprint?'stale':stroke.withheld||stroke.subpaths.some(p=>p.withheld)?'withheld':
      stroke.subpaths.length!==1?'multiple':n?'covered':'clear';
    return {ref:short('s',i),id,source:status==='stale'?'stale':'current',kind:'path',owner,status,bounds,bound,
      row:[id,owner,status,+bound,n,rounded(bounds)],detail:()=>({selection:record.selection,reason:stroke.withheld})};
  });
}

// Report declared paints, not a guessed CSS cascade or sampled pixel values.
function inkRows({model,index,bindings}){
  const {entries}=layoutGeometry(model,index),surfaces=surfaceBindings(model.rig),rows=[];
  function visit(node,parent,inherited){
    if(!Array.isArray(node))return;
    const [kind,a]=node,id=a.id;
    if(['defs','mask','clipPath','marker','pattern','symbol'].includes(kind))return;
    const surface=surfaces.has(id)?{...surfaces.get(id),target:id}:inherited;
    if(id&&['path','line','polyline','polygon','rect','circle','ellipse','use','image'].includes(kind)){
      const owner=surface?.target??parent??null,bound=!!surface||bindings.has(id);
      const {bounds,error}=entries.get(id)??{},status=error?'unmeasured':'source';
      const paint=k=>a.style?.match(new RegExp('(?:^|;)\\s*'+k+'\\s*:\\s*([^;]+)','i'))?.[1]?.trim()??a[k]??null;
      const paints=[paint('stroke'),paint('fill')];
      rows.push({ref:short('i',rows.length),id,kind,owner,status,bounds,bound,paints,targets:[surface?.id,surface?.link],
        row:[id,owner,kind,+bound,rounded(bounds),...paints,paint('stroke-width'),paint('opacity')],
        detail:()=>({parent,surface,error})});
    }
    for(let i=2;i<node.length;i++)visit(node[i],id??parent,surface);
  }
  visit(model.source.svg);
  return rows;
}

const tables={
  parts:[partRows,'id kind owner status source bound box'],
  links:[linkRows,'part owner type hypothesis status source bound foreground endpoints'],
  strokes:[strokeRows,'id foreground status bound spans box'],
  ink:[inkRows,'id owner tag bound box stroke fill width opacity']
};

export function selection(q){
  if(q.q!==undefined&&typeof q.q!=='string')throw Error('q 应为检索词');
  const {region,refs,owner,status,kind,bound}=q,term=q.q?.toLowerCase();
  if(region!==undefined&&(!Array.isArray(region)||region.length!==4||!region.every(Number.isFinite)||region[2]<=0||region[3]<=0))
    throw Error('region 应为静止原稿坐标 [x,y,宽,高]');
  if(q.inside!==undefined&&(!region||typeof q.inside!=='boolean'))throw Error('inside 需为布尔值并带 region');
  if(refs!==undefined&&(!Array.isArray(refs)||!refs.every(r=>typeof r==='string')))throw Error('refs 应为短号数组');
  if(bound!==undefined&&typeof bound!=='boolean')throw Error('bound 应为布尔值');
  return r=>{
    if(refs&&!refs.includes(r.ref)||kind!==undefined&&r.kind!==kind||status!==undefined&&r.status!==status||
       bound!==undefined&&r.bound!==bound)return false;
    if(owner!==undefined&&r.owner!==owner&&r.ownerId!==owner&&r.foreground!==owner&&!(q.table==='ink'&&r.targets.includes(owner)))return false;
    if(q.source!==undefined&&q.source!==r.source)return false;
    if(q.hypothesis!==undefined&&q.hypothesis!==r.hypothesis)return false;
    if(q.paint&&!r.paints?.some(p=>p?.toLowerCase()===q.paint.toLowerCase()))return false;
    if(term&&![r.id,r.kind,r.owner,r.foreground,...r.targets??[]].some(v=>v?.toLowerCase().includes(term)))return false;
    if(!region)return true;
    const [x,y,w,h]=region,b=r.bounds;
    if(q.inside)return b&&b[0]>=x&&b[1]>=y&&b[2]<=x+w&&b[3]<=y+h;
    return b&&b[0]<=x+w&&b[1]<=y+h&&b[2]>=x&&b[3]>=y;
  };
}

export function candidatePage(catalog,q){
  const {table,limit=8,cursor=0}=q;
  if(!Object.hasOwn(tables,table))throw Error('table 请选择 parts、links、strokes 或 ink');
  if(q.paint!==undefined&&(table!=='ink'||typeof q.paint!=='string'||!q.paint))throw Error('paint 仅用于 ink 的声明颜色');
  if(q.hypothesis!==undefined&&table!=='links')throw Error('hypothesis 仅用于 links');
  if(!Number.isSafeInteger(limit)||limit<1||limit>30||!Number.isSafeInteger(cursor)||cursor<0)throw Error('limit 为 1–30，cursor 为非负整数');
  const [build,cols]=tables[table];
  let rows=build(catalog);
  if(table==='links')rows=rows.filter((_,i)=>catalog.active('l',catalog.links[i]));
  if(table==='strokes')rows=rows.filter((_,i)=>catalog.active('s',catalog.strokes[i]));
  const matches=rows.filter(selection(q)),total=matches.length;
  const page=matches.slice(cursor,cursor+limit),end=cursor+page.length;
  return {table,total,next:end<total?end:undefined,cols:'ref '+cols+(q.detail?' detail':''),
    rows:page.map(r=>[r.ref,...r.row,...(q.detail?[r.detail()]:[])])};
}
