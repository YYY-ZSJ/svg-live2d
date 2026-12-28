import {findContours,checkContourExpectation} from './ai-contours.mjs';
import {checkLayerIds,regionObjects,describeObjects,checkDetail,detailTable} from './ai-objects.mjs';
import {findModelValues,modelKinds} from './ai-adjust.mjs';
import {findForms} from './ai-forms.mjs';
import {findParts} from './ai-parts.mjs';
import {describePoints} from './ai-path-query.mjs';
import {describeEnds} from './ai-path-ends.mjs';
import {fields} from './ai-cues.mjs';
import {trackRows,materialRows} from './ai-keys.mjs';
import {indexLayers} from './layer-tree.mjs';
import {faceMapping} from './face-response.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {findWear,wearLabel} from './ai-outfit-query.mjs';
import {skinInfluences} from './ai-weights-query.mjs';

export function projectBrief(model){
  const {rig,animation:a}=model;
  return {title:model.title,revision:model.revision,view:model.view,duration:a.duration,loop:a.loop,
    face:faceMapping(rig.parameters),
    counts:{params:Object.keys(rig.parameters).length,bones:rig.bones?.length??0,skins:rig.skins?.length??0,
      tracks:Object.keys(a.tracks).length+(a.propertyTracks?.length??0),clips:a.clips?.length??0,layers:a.layers?.length??0,
      ...rig.sliders?.length&&{sliders:rig.sliders.length}},
    next:'ai 工程 find 关键词，ai help motion，ai 工程 do 请求'};
}

const references=['constraints','attachments','slots','orders','physics','pendulums','forms','deformers','outfits'];
const extras=modelKinds.filter(kind=>!references.includes(kind)&&!['bones','skins','sliders'].includes(kind));
const kinds=['params','bones','skins','nodes','clips','layers','tracks','materials','sliders',...references,...extras];

function* candidates(model,kind,request){
  const {rig,source,animation:a}=model;
  const use=k=>!kind||kind===k;
  if(use('params'))for(const [id,p] of Object.entries(rig.parameters))
    yield {kind:'params',id,label:p.label,min:p.min,max:p.max,unit:p.unit,channel:p.channel};
  if(use('bones'))for(const {id,parent,length,x,y,angle,scaleX,scaleY,shear} of rig.bones??[])
    yield {kind:'bones',id,parent,length,...request?.detail&&{x,y,angle,scaleX,scaleY,shear}};
  if(use('skins'))for(const {id,target,mesh} of rig.skins??[])yield {kind:'skins',id,target,points:mesh?.vertices.length};
  for(const name of extras.includes(kind)?[kind]:references){
    if(!use(name))continue;
    for(const r of rig[name]??[]){
      const id=r.id??r.target;
      if(typeof id!=='string')continue;
      if(name==='outlines'){
        yield {kind:name,id,target:r.target,points:r.refs.length,axes:r.axes.map(a=>a.parameter).join(' '),
          keys:r.keys.length,...request.detail&&{positions:r.axes.map(a=>a.keys.slice(0,12))}};
        continue;
      }
      const bone=r.bone??r.bones?.join(' ');
      const target=typeof r.target==='string'?r.target:r.targetBone??r.parent;
      yield {kind:name,id,type:r.type??r.kind??r.solver,bone,target:target===id?undefined:target,active:r.active,...wearLabel(name,r,request?.detail),
        axes:r.axes?.map(a=>a.parameter).join(' '),driver:typeof r.driver==='string'?r.driver:undefined};
    }
  }
  if(use('clips'))for(const {id,label,duration} of a.clips??[])yield {kind:'clips',id,label,duration};
  if(use('sliders'))for(const slider of rig.sliders??[]){
    const value=structuredClone(slider);
    yield kind?value:{kind:'sliders',...value};
  }
  if(use('layers'))for(const source of a.layers??[]){
    const {id,clip,start,end,enabled,weight,fadeIn,fadeOut,rate,offset,loop,mode}=source;
    const layer={kind:'layers',id,clip,start,end,enabled,weight,fadeIn,fadeOut};
    if(rate!=null&&rate!==1)layer.rate=rate;
    if(offset)layer.offset=offset;
    if(loop)layer.loop=true;
    if(mode&&mode!=='override')layer.mode=mode;
    for(const key of ['fadeCurve','eventMinWeight','volume','pan','muted'])if(source[key]!=null)layer[key]=source[key];
    yield layer;
  }
  if(use('tracks'))yield* trackRows(model,request);
  if(kind==='materials')yield* materialRows(model,request);
  if(use('nodes'))for(const {id,tag,label,depth} of indexLayers(source.svg).rows)
    if(id)yield {kind:'nodes',id,tag,depth,label:label===id?undefined:label};
}

function selectedLayers(model,ids){
  checkLayerIds(ids);
  const layers=new Map();
  for(const row of candidates(model,'nodes'))layers.set(row.id,row);
  return {matches:ids.map(id=>layers.get(id)).filter(Boolean),missing:ids.filter(id=>!layers.has(id))};
}

function searchTerms(q){
  const terms=Array.isArray(q)?q:[q];
  if(!terms.length||terms.length>8||terms.some(v=>typeof v!=='string'||Array.isArray(q)&&!v.trim()))
    throw Error('q 需要一个关键词或 1 至 8 个非空关键词');
  return terms.map(s=>s.trim().toLowerCase()).filter(Boolean);
}

function matchingRows(model,kind,request,area,terms){
  const matches=[];
  for(const row of candidates(model,kind,request)){
    if(request.tag&&row.tag!==request.tag||area&&!area.ids.has(row.id))continue;
    if(!terms.length||Object.values(row).some(v=>typeof v==='string'&&terms.some(k=>v.toLowerCase().includes(k))))
      matches.push(row);
  }
  if(terms.length)matches.sort((a,b)=>Number(terms.includes(b.id.toLowerCase()))-Number(terms.includes(a.id.toLowerCase())));
  return {matches};
}

export function findItems(model,queryArgs={}){
  if(queryArgs?.wear!==undefined)return findWear(model,queryArgs);
  if(queryArgs?.contours!==undefined)return findContours(model,queryArgs);
  if(queryArgs?.select!==undefined||queryArgs?.ids!==undefined&&modelKinds.includes(queryArgs?.kind))
    return findModelValues(model,queryArgs);
  if(queryArgs?.forms!==undefined)return findForms(model,queryArgs);
  if(queryArgs?.parts!==undefined)return findParts(model,queryArgs);
  const {kind,tag,q='',ids,cursor=0,limit=ids===undefined?6:20,region,inside=false,detail=false,ends=false,points=false}=fields(queryArgs,
    ['kind','tag','q','ids','cursor','limit','region','inside','detail','ends','points','clip','at'],'find');
  if(kind!=='tracks'&&kind!=='materials'&&(queryArgs.clip!==undefined||queryArgs.at!==undefined))
    throw Error('clip 和 at 用于 tracks 或 materials 查询');
  checkDetail(detail);
  if(points!==false&&ids===undefined)throw Error('points 仅限 ids 名单查询，用 points.region 选择原画范围');
  if(ends!==false&&ids===undefined)throw Error('ends 仅限 ids 名单查询');
  if(typeof inside!=='boolean'||inside&&region===undefined)throw Error('inside 是区域查询的布尔选项');
  if(ids!==undefined&&(tag!==undefined||queryArgs.q!==undefined||region!==undefined))
    throw Error('ids 按名单查图层，不能同时使用 q、tag 或 region');
  if(tag!==undefined&&(typeof tag!=='string'||!tag.trim()))throw Error('tag 需要 SVG 标签名，例如 g 或 path');
  const nodes=region!==undefined||tag||ids!==undefined;
  if(nodes&&kind&&kind!=='nodes')throw Error('区域、tag 和 ids 只适用于 SVG 图层');
  const area=region===undefined?undefined:regionObjects(model,region,inside,tag==='g');
  if(kind&&!kinds.includes(kind))throw Error('未知查询类型 '+kind);
  const max=detail==='table'&&kind==='params'?160:20;
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>max)
    throw Error('cursor 从 0 开始，limit 为 1 至 '+max+' 的整数');
  const type=nodes||(!kind&&detail==='table')?'nodes':kind;
  const {matches,missing}=ids===undefined?matchingRows(model,type,queryArgs,area,searchTerms(q)):selectedLayers(model,ids);
  const items=matches.slice(cursor,cursor+limit);
  let scene=ends===false?area?.scene:describeEnds(model,items,ends);
  if(points!==false)scene=describePoints(model,items,points,scene);
  if(detail){
    describeObjects(model,items,scene);
    for(const row of items)if(row.kind==='skins')
      Object.assign(row,skinInfluences(model.rig.skins.find(s=>s.id===row.id)));
  }
  if(area)for(const row of items)if(area.groups.has(row.id))row.unnamedChildren=true;
  return {revision:model.revision,total:matches.length,...detail==='table'?detailTable(items):{items},
    unresolved:area?.unresolved,...missing?.length&&{missing},...matches.length>cursor+limit&&{next:cursor+limit}};
}

export function sampleItems(model,request){
  const {times,params=[],bones=[],sliders=[],space='world',digits}=fields(request,['times','params','bones','sliders','space','digits'],'sample');
  if(digits!==undefined&&(!Number.isInteger(digits)||digits<0||digits>12))throw Error('digits 需要 0 至 12 的整数');
  const output=digits===undefined?v=>v:v=>+v.toFixed(digits);
  if(!['world','solved'].includes(space))throw Error('space 需要 world 或 solved');
  if(!Array.isArray(times)||!times.length||times.length>24||times.some(t=>!Number.isFinite(t)||t<0||t>model.animation.duration))
    throw Error('times 需要 1 到 24 个主轴内的秒数');
  const channels=[params,bones,sliders];
  if(!channels.every(Array.isArray))throw Error('params、bones 和 sliders 需要 ID 数组');
  const count=params.length+bones.length+sliders.length;
  if(!count||count>16)throw Error('请通过 params、bones 或 sliders 指定 1 到 16 条通道');
  if(channels.some(keys=>keys.some(k=>typeof k!=='string'||!k)))throw Error('参数、骨骼和滑块 ID 需要字符串');
  for(const name of params)if(!Object.hasOwn(model.rig.parameters,name))throw Error('参数不存在 '+name);
  for(const name of bones)if(!model.rig.bones?.some(b=>b.id===name))throw Error('骨骼不存在 '+name);
  const frames=evaluateFrames(model,times.map(time=>({time})),{bones,sliders});
  const columns=['seconds',...params,...bones.map(b=>space+'.'+b),...sliders.map(id=>'slider.'+id)];
  const result={revision:model.revision,columns,rows:[]};
  for(const frame of frames){
    const matrices=space==='solved'?frame.skeleton?.solvedWorld:frame.skeleton?.world;
    const row=[frame.time,...params.map(k=>output(frame.pose[k])),...bones.map(k=>matrices.get(k).map(output))];
    if(sliders.length&&!result.sliderFields){
      result.sliderFields=['value','local','fraction','weight'];
      result.sliderClips=Object.fromEntries(sliders.map(id=>[id,frame.sliders[id].clip]));
    }
    for(const id of sliders)row.push(result.sliderFields.map(k=>output(frame.sliders[id][k])));
    result.rows.push(row);
  }
  return result;
}

// Check the driven result at presentation time, after all clips and parameter links.
export function checkSamples(model,expect){
  if(expect===undefined)return;
  if(!Array.isArray(expect)||!expect.length||expect.length>24)throw Error('expect 需要 1 到 24 个检查时刻');
  let checked=0;
  const rows=expect.map((row,i)=>{
    const path='expect['+i+']';
    if(row?.contours!==undefined){
      checked+=checkContourExpectation(model,row,path);
      return null;
    }
    const {at,values,tolerance=1e-5}=fields(row,['at','values','tolerance'],path);
    if(!Number.isFinite(at)||at<0||at>model.animation.duration)throw Error(path+' 的 at 超出主轴');
    if(!Number.isFinite(tolerance)||tolerance<0)throw Error(path+' 的 tolerance 需要非负数');
    fields(values,Object.keys(model.rig.parameters),path+'.values');
    if(!Object.keys(values).length||!Object.values(values).every(Number.isFinite))throw Error(path+' 需要数值目标');
    return {time:at,values,path,tolerance};
  }).filter(Boolean);
  if(!rows.length)return checked;
  for(const {pose,values,path,time,tolerance} of evaluateFrames(model,rows)){
    for(const [id,value] of Object.entries(values)){
      const actual=pose[id];
      if(!Number.isFinite(actual)||Math.abs(actual-value)>tolerance){
        const error=Error(time+' 秒的 '+id+' 期望 '+value+'，合成后为 '+actual);
        error.at=path+'.values.'+id;
        error.hint='用 sample 查目标时刻，再查叠加层权重与参数联动';
        throw error;
      }
      checked++;
    }
  }
  return checked;
}
