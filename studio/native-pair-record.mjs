import {setValue} from './change-data.mjs';
import {validContinuation} from './hair-continuation.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);

export function importNativePairs(model,index,report){
  const fp=sourceFingerprint(model),s=model.structure??svgStructure(model);
  if(!report||report.sourceRevision!==model.revision||report.sourceFingerprint!==fp)
    throw Error('配对依据已过期，请重新测量当前原稿');
  if(s.sourceFingerprint!==fp)throw Error('请先对修改后的原稿重新运行结构分析，再测量端点');
  const {scope,grid,visible,connections,foreground}=report;
  if(report.schema!==1||report.basis!=='native-endpoint-paint-removal'||!/^([a-f0-9]{24})$/.test(scope)||
      !index.has(foreground)||!grid||![grid.x,grid.y,grid.step].every(Number.isFinite)||grid.step<=0||
      ![grid.w,grid.h].every(n=>Number.isInteger(n)&&n>0&&n<=2048)||!Array.isArray(visible)||!Array.isArray(connections))
    throw Error('当前前件、取景或端点观测无效');
  const parts=[...s.parts],owners=new Map(),traces=[];
  for(const t of visible){
    const target=t.surfaceCandidate;
    if(t.id!=='native/'+scope+'/'+target||index.get(target)?.[0]!=='path'||owners.has(t.id)||
       !Array.isArray(t.points)||t.points.length<2||!t.points.every(pair)||!Array.isArray(t.endpointPaint)||
       t.endpointPaint.length!==2||!t.endpointPaint.some(Boolean))throw Error('可见笔触的源身份或端点依据无效');
    if(!Array.isArray(t.localToRoot)||t.localToRoot.length!==6||!t.localToRoot.every(Number.isFinite))throw Error('原稿笔触缺少材料坐标 '+target);
    let part=parts.find(p=>p.id===target);
    if(part&&(part.targets.length!==1||part.targets[0]!==target))
      throw Error('该笔触已作为多绘片部件使用，请先为原稿笔触拆出独立部件 '+target);
    if(!part){
      part={id:target,targets:[target],kind:'unknown',owner:null,status:'unknown',confidence:0,
        evidence:['native open stroked path with a measured change to the composite'],
        visible:{source:'native-paint-removal',targets:[target]},completion:{targets:[],basis:'unknown'}};
      parts.push(part);
    }
    owners.set(t.id,part.id);traces.push({...structuredClone(t),nativePairScope:scope});
  }
  for(const c of connections){
    if(!validContinuation(c)||c.type!=='strand-continuation'||c.nativePairScope!==scope||c.status!=='candidate'||
       c.part!==owners.get(c.ends[0][0])||c.owner!==owners.get(c.ends[1][0])||!['inferred','alternative'].includes(c.hypothesis))
      throw Error('连接未引用本次检查中的两个可见源端');
    for(const [id,end] of c.ends)if(!traces.find(t=>t.id===id)?.endpointPaint[end])throw Error('所引端点没有观察到原画贡献');
    if(c.outlineWitnesses!==undefined){
      if(!Array.isArray(c.outlineWitnesses)||!c.outlineWitnesses.length||!c.outlineWitnesses.every(w=>
        index.get(w.source)?.[0]==='path'&&Number.isSafeInteger(w.subpath)&&w.subpath>=0&&Number.isFinite(w.fitMaxPx)&&w.fitMaxPx>=0&&
        Number.isFinite(w.arcLengthPx)&&w.arcLengthPx>0&&[w.visibleRunPx,w.endOffsetsPx,w.visibleMaximumBorderDistancePx].every(pair)))
        throw Error('色片边界记录缺少源路径、对应子路径或双端实测');
    }else if(c.outlinePath)throw Error('分段续线缺少实际色片边界依据');
  }
  const prior=s.connections??[],byId=new Map(prior.map(v=>[v.id,v])),fresh=new Set(connections.map(c=>c.id));
  const kept=prior.filter(c=>!fresh.has(c.id)&&(c.nativePairScope!==scope||c.review));
  const next=connections.map(c=>{
    const old=byId.get(c.id);
    if(old&&old.nativePairScope!==scope){
      if(!old.nativePairScope||old.part!==c.part||old.owner!==c.owner||JSON.stringify(old.cubic)!==JSON.stringify(c.cubic))
        throw Error('连接 ID 已用于另一种源几何 '+c.id);
      // The same source endpoints and hidden arc can be witnessed through nested foregrounds.
      // Preserve the original connection, traces and any reviewed binding.
      const currentFront=s.hairTracks?.nativePairScopes?.[old.nativePairScope]?.foreground;
      return {...old,possibleForegrounds:[...new Set([currentFront,...(old.possibleForegrounds??[]),
        foreground,...(c.possibleForegrounds??[])].filter(Boolean))]};
    }
    const entry=structuredClone(c);
    if(old?.possibleForegrounds)entry.possibleForegrounds=[...new Set([...old.possibleForegrounds,...(c.possibleForegrounds??[])])];
    return old?.review?{...entry,status:old.status,review:old.review}:entry;
  });
  const tracks=s.hairTracks??{},scopes=tracks.nativePairScopes??{};
  const {visible:_traces,connections:_links,...observation}=report;
  return [setValue(model,['structure'],{...s,parts,connections:[...kept,...next],
    hairTracks:{...tracks,visible:[...(tracks.visible??[]).filter(t=>t.nativePairScope!==scope),...traces],
      nativePairScopes:{...scopes,[scope]:structuredClone(observation)}}})];
}
