import {fields} from './ai-cues.mjs';

const range=(list,cursor,limit)=>({total:list.length,items:list.slice(cursor,cursor+limit),
  ...cursor+limit<list.length&&{next:cursor+limit}});

function detail(issue){
  const {faces,changedBy,reason,...rest}=issue;
  if(faces?.length){
    rest.faceCount=faces.length;
    rest.worst=faces.reduce((a,b)=>a.areaRatio<=b.areaRatio?a:b);
  }
  if(changedBy?.length){
    rest.changedBy=changedBy.slice(0,4);
    if(changedBy.length>4)rest.changes=changedBy.length;
  }
  if(reason)rest.reason=reason.slice(0,240);
  return rest;
}

function renderGroups(rendering,frames,id,method,at){
  if(!rendering)throw Error('报告缺少绘制记录，请用新版 see 或 do 加 --audit --report 重新生成');
  const groups=new Map();
  for(const [target,runs] of Object.entries(rendering)){
    if(id&&target!==id)continue;
    for(const {from,to,draw} of runs){
      if(method&&method!==draw.method)continue;
      if(at!==undefined){
        if(from<=at&&at<=to)groups.set(target,{id:target,...draw});
        continue;
      }
      const key=JSON.stringify([target,draw.method,draw.reason]);
      let group=groups.get(key);
      if(!group){
        group={id:target,firstTime:frames[from].time,sampleCount:0};
        groups.set(key,group);
      }
      // sampledFaces counts work per native path, not the face count of the mesh.
      if(!group.sampleCount||(draw.sampledFaces??0)>(group.sampledFaces??0))
        Object.assign(group,draw,{peakTime:frames[from].time});
      group.sampleCount+=to-from+1;
    }
  }
  return [...groups.values()];
}

function watchRows(watch,frames,id){
  if(!watch)throw Error('报告缺少画面贡献记录，请在 --audit 里指定 watch，再用 --report 保存');
  return watch.items.filter(row=>!id||row.id===id).map(row=>({...row,firstTime:frames[0].time,
    peakTime:row.lossTime??row.lid?.coverageTime??row.lid?.scaleTime??row.time}));
}

function contactRows(frames,id){
  const results=new Map();
  for(const frame of frames)for(const c of frame.contacts??[]){
    if(id&&c.id!==id)continue;
    let row=results.get(c.id);
    if(!row){
      row={id:c.id,firstTime:frame.time,sampleCount:0,peakTime:frame.time,peakError:c.error};
      results.set(c.id,row);
    }
    row.sampleCount++;
    if(c.since===frame.time)row.holds=(row.holds??0)+1;
    if(c.error>row.peakError){row.peakTime=frame.time;row.peakError=c.error;}
  }
  return [...results.values()];
}

const filters={contacts:'id 选中一个接触点',watch:'id 选中一个绘片',change:'id 选中 change ',
  rendering:'id 和 method 选中一个绘制组',issues:'id 或 code 选中一个异常组'};

function selectFrame(frames,groups,at,params,kind){
  let time=at;
  if(at==='peak'||at==='first'){
    if(groups.length!==1)throw Error('请用 '+filters[kind]+'再查 '+at);
    time=groups[0][at+'Time'];
    if(time===undefined)throw Error('该组没有可用的实测时刻');
  }
  if(!Number.isFinite(time))throw Error('at 需要秒数、first 或 peak');
  let min=Infinity,max=-Infinity,index=0;
  for(const [i,row] of frames.entries()){
    min=Math.min(min,row.time);max=Math.max(max,row.time);
    if(Math.abs(row.time-time)<Math.abs(frames[index].time-time))index=i;
  }
  if(time<min||time>max)throw Error('诊断范围 '+min+' 到 '+max+' 秒');
  const frame=frames[index],pose=params.length?Object.create(null):undefined;
  for(const name of params){
    if(!Object.hasOwn(frame.pose??{},name))throw Error('该帧没有参数 '+name);
    pose[name]=frame.pose[name];
  }
  return {frame,index,pose};
}

export function readIssues(report,request={}){
  const {summary,frames,passed,rendering,watch:measurements,change}=report?.details??report??{};
  if(!Array.isArray(summary)||!Array.isArray(frames)||!frames.length||typeof passed!=='boolean')
    throw Error('请提供 see 或 do 使用 --audit --report 保存的运动诊断');
  const {kind='issues',code,id,at,method,params=[],cursor=0,limit=4}=fields(request,
    ['kind','code','id','at','method','params','cursor','limit'],'issues');
  if(typeof kind!=='string'||!Object.hasOwn(filters,kind))throw Error('kind 需要 issues、rendering、contacts、watch 或 change');
  const draws=kind==='rendering',tracks=kind==='watch',visual=kind==='change';
  if((kind!=='issues'&&code!==undefined)||(!draws&&method!==undefined))throw Error('code 只查异常，method 只查 rendering');
  if([code,id,method].some(v=>v!==undefined&&(typeof v!=='string'||!v.trim())))throw Error('code、id 和 method 需要名称');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>16)
    throw Error('cursor 从 0 开始，limit 需要 1 到 16 的整数');
  if(!Array.isArray(params)||params.length>12||params.some(p=>typeof p!=='string'||!p))throw Error('params 最多指定 12 个参数');
  const matches=row=>(!id||row.id===id)&&(!code||row.code===code);
  let groups;
  if(draws)groups=renderGroups(rendering,frames,id,method);
  else if(visual){
    if(!change)throw Error('报告缺少两版画面对照，请在 --audit 里指定 change，再用 --report 保存');
    groups=[{id:'change',...change,firstTime:change.range[0]/change.fps,peakTime:change.peak?.time}].filter(matches);
  }
  else if(tracks)groups=watchRows(measurements,frames,id);
  else if(kind==='contacts')groups=contactRows(frames,id);
  else groups=summary.filter(matches);
  const base={passed,frames:frames.length,...kind==='issues'?{groups:summary.length}:{kind,issueGroups:summary.length}};
  if(tracks)Object.assign(base,{pixels:measurements.pixels,front:measurements.front,threshold:measurements.threshold});
  if(at===undefined){
    if(params.length)throw Error('请指定 at 再查询参数');
    return {...base,...range(groups,cursor,limit)};
  }
  const timeline=visual?frames.filter(f=>f.change):frames;
  if(!timeline.length)throw Error('报告缺少实际画面采样帧');
  const {frame,pose,index}=selectFrame(timeline,groups,at,params,kind);
  if(kind!=='issues'){
    const failed=frame.issues.some(row=>row.code==='evaluation-failed'||(tracks&&row.code==='visibility-failed')||
      (kind==='contacts'&&row.code==='contact-unmeasurable'&&matches(row)));
    let rows=frame[kind]??[];
    if(draws)rows=renderGroups(rendering,frames,id,method,index);
    else if(visual)rows=failed?[]:[{id:'change',...frame.change}];
    if(!draws)rows=rows.filter(matches);
    return {...base,time:frame.time,pose,...failed&&{failed},...range(rows,cursor,limit)};
  }
  const page=range(frame.issues.filter(matches),cursor,limit);
  const contact=id?frame.contacts?.find(c=>c.id===id):undefined;
  const watch=id?frame.watch?.find(c=>c.id===id):undefined;
  return {...base,time:frame.time,pose,contact,...watch&&{watch},...page,items:page.items.map(detail)};
}
