import {fields} from './ai-cues.mjs';
import {checkedRegion,checkLayerIds} from './ai-objects.mjs';
import {indexTree,checkedPose} from './document-read.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {at} from './geometry.mjs';
import {subpaths} from './path-subpaths.mjs';
import {bindOutline} from './outline-forms.mjs';
import {traceContour,contourClearance} from './outline-clearance.mjs';
import {evaluateFrames} from './capture-timeline.mjs';

const number=n=>+n.toFixed(6);
const defaultTolerance=.05;

// Only compare likely nested curves, never all pairs in a large drawing.
function nestedPairs(candidates,page){
  const maxPairs=64,pairs=[];
  const closed=candidates.filter(c=>c.closed&&c.area!==0);
  let count=0;
  for(const inner of closed){
    if(!page.has(inner.i))continue;
    const [x,y,r,b]=inner.bounds;
    const parents=closed.filter(outer=>{
      const [l,t,right,bottom]=outer.bounds;
      return Math.abs(outer.area)>Math.abs(inner.area)&&l<=x&&t<=y&&right>=r&&bottom>=b;
    }).sort((a,b)=>Math.abs(a.area)-Math.abs(b.area));
    for(const outer of parents){
      if(++count>maxPairs)throw Error('包含候选过多，请缩小 region 或 limit');
      const {state,gap,opposite}=contourClearance(outer,inner,defaultTolerance);
      if(state==='outside')continue;
      pairs.push([outer.i,inner.i,number(gap),state,opposite]);
      break;
    }
  }
  return {pairCols:['outer','inner','gap','state','opposite'],pairs};
}

function* contourRows(paths,box){
  for(const {id,d,matrix} of paths){
    for(const [i,part] of subpaths(pathSegments(d)).entries()){
      const outline=traceContour(part,matrix,defaultTolerance);
      const {bounds:[x,y,r,b]}=outline;
      if(box&&(r<box[0]||b<box[1]||x>box[0]+box[2]||y>box[1]+box[3]))continue;
      yield {id,i,part,outline,bounds:[x,y,r-x,b-y].map(number)};
    }
  }
}

function listContours(paths,request){
  const multi=request.contours===true;
  const {region,cursor=0,limit=8,nested=false}=fields(request,['contours','region','cursor','limit',multi?'ids':'nested'],'find');
  if(typeof nested!=='boolean')throw Error('nested 需要布尔值');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>24)
    throw Error('cursor 从 0 开始，limit 为 1 至 24');
  const box=region===undefined?null:checkedRegion(region);
  const rows=[],candidates=[];
  let total=0;
  for(const {id,i,part,outline,bounds} of contourRows(paths,box)){
    if(nested)candidates.push({i,...outline});
    if(total++<cursor||rows.length>=limit)continue;
    if(multi){
      const last=part.end-(part.closed?2:1),empty=last<part.edgesStart;
      rows.push([id,i,empty?null:part.edgesStart,empty?null:last,part.closed,bounds]);
    }else rows.push([i,part.first,part.end-1,outline.closed,...bounds]);
  }
  const cols=multi?['id','contour','firstDraw','lastDraw','closedZ','box']:['index','start','end','closed','x','y','width','height'];
  return {total,cols,rows,...nested&&nestedPairs(candidates,new Set(rows.map(r=>r[0]))),...total>cursor+limit&&{next:cursor+limit}};
}

function poses(model,{parameter,values,times}){
  if(times!==undefined){
    if(parameter!==undefined||values!==undefined||!Array.isArray(times)||!times.length||times.length>24||
      times.some(t=>!Number.isFinite(t)||t<0||t>model.animation.duration))
      throw Error('times 需要主轴内 1 至 24 个秒数，不能与 parameter、values 混用');
    return Array.from(evaluateFrames(model,times.map(time=>({time}))),f=>[f.time,f.pose]);
  }
  if(parameter===undefined&&values===undefined)return [['pose',model.pose]];
  if(typeof parameter!=='string'||!Array.isArray(values)||!values.length||values.length>24)
    throw Error('请给 parameter 和 1 至 24 个参数值 values');
  return values.map(x=>[x,{...model.pose,...checkedPose(model.rig,{[parameter]:x})}]);
}

function compare(model,d,m,request){
  const {contours:id,pair,parameter,times,tolerance=defaultTolerance}=fields(request,
    ['contours','pair','parameter','values','times','tolerance'],'find');
  if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||!pair.every(i=>Number.isSafeInteger(i)&&i>=0))
    throw Error('pair 需要不同的 [外圈号,内圈号]');
  if(!Number.isFinite(tolerance)||tolerance<=0)throw Error('tolerance 应为正数');
  const draw=bindOutline(d,(model.rig.outlines??[]).filter(f=>f.target===id));
  const rows=[];
  let first,peak;
  for(const [value,pose] of poses(model,request)){
    const parts=subpaths(pathSegments(draw(pose)));
    const [outer,inner]=pair.map(i=>{
      if(!parts[i])throw Error(id+' 没有子路径 '+i);
      return traceContour(parts[i],m,tolerance);
    });
    const hit=contourClearance(outer,inner,tolerance);
    rows.push([value,number(hit.gap),hit.state,hit.opposite]);
    if(!peak||hit.gap<peak.gap)peak={value,...hit};
    if(hit.state==='outside')first??=value;
  }
  const worst={value:peak.value,segments:peak.segments,point:peak.point.map(number)};
  return {pair,tolerance,cols:[times?'seconds':parameter??'pose','gap','state','opposite'],rows,firstOutside:first,worst};
}

function contourMatrix(entries,id){
  const item=entries.get(id);
  if(!item?.matrix||item.error)throw Error(item?.error??'轮廓不可测 '+id);
  return item.matrix;
}

export function contourSpace(model,index,id){
  return contourMatrix(layoutGeometry(model,index,{ids:[id]}).entries,id);
}

export function cutSpan(d,segments){
  if(!Array.isArray(segments)||segments.length!==2||!segments.every(Number.isSafeInteger))
    throw Error('segments 需要两个段号 [首段,末段]');
  const [first,last]=segments,all=pathSegments(d);
  const parts=subpaths(all),part=parts.find(p=>p.first<=first&&first<p.end);
  if(!part?.closed||first<part.edgesStart||first>last||last>=part.end-1){
    const hint=part?.closed&&part.edgesStart<part.end-1?'。该轮廓的绘制段为 '+part.edgesStart+'–'+(part.end-2):'';
    throw Error('取同一条闭合轮廓内连续的绘制段，不含 M 和 Z'+hint);
  }
  if(first===part.edgesStart&&last===part.end-2)
    throw Error('整条子路径改用 contour，单轮廓须保留原件的一部分');
  return {all,first,last,start:all[first].from,end:all[last].end};
}

export function findContours(model,request){
  const id=request.contours,index=indexTree(model.source.svg);
  if(id===true){
    const {ids}=request;
    checkLayerIds(ids);
    for(const target of ids)if(index.get(target)?.[0]!=='path')throw Error('contours 需要已有的路径 ID '+target);
    const {entries}=layoutGeometry(model,index,{ids});
    const paths=ids.map(id=>({id,d:index.get(id)[1].d,matrix:contourMatrix(entries,id)}));
    return {revision:model.revision,space:'svg',...listContours(paths,request)};
  }
  const node=index.get(id);
  if(node?.[0]!=='path')throw Error('contours 需要已有的路径 ID');
  const matrix=contourSpace(model,index,id),d=node[1].d;
  if(request.segments!==undefined){
    const {segments}=fields(request,['contours','segments'],'find');
    const {start,end}=cutSpan(d,segments);
    const svg=p=>at(matrix,p).map(number);
    return {revision:model.revision,id,segments,svg:[svg(start),svg(end)],local:[start,end]};
  }
  const result=request.pair===undefined?listContours([{id,d,matrix}],request):compare(model,d,matrix,request);
  return {revision:model.revision,id,space:'svg',...result};
}

export function checkContourExpectation(model,request,path){
  const {minGap=0,...query}=request;
  try{
    if(!query.pair||!Number.isFinite(minGap)||minGap<0)throw Error('检查轮廓需要 pair，minGap 为非负间隙');
    const {rows,tolerance,worst,id}=findContours(model,query);
    const [value,gap,state]=rows.reduce((a,b)=>a[1]<=b[1]?a:b);
    if(state!=='inside'||gap<minGap+tolerance/2){
      const axis=query.times?'主轴秒':query.parameter??'当前姿态';
      const info=Error(id+' '+axis+' '+value+' 处间距 '+gap+'，段 '+worst.segments.join('/')+'，需留足 '+minGap+' 及测量余量');
      info.hint='用 find 查询同一对 contours，按段号和原画位置查看最窄处。贴边时可收紧 tolerance 后复验';
      throw info;
    }
    return rows.length;
  }catch(error){error.at=path+'.contours';throw error;}
}
