// Injected by benchmark_batch.py into a frozen SDK page. None of these
// checks run in the product player.
function watchContext(gl,frame){
  const canvas=gl.canvas,state={before:[],after:[],lostAt:[],restoredAt:[]};
  const lost=()=>state.lostAt.push(frame()),restored=()=>state.restoredAt.push(frame());
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restored);
  function drain(codes){
    for(let code=gl.getError();code!==gl.NO_ERROR;code=gl.getError()){
      codes.push(code);
      if(code===gl.CONTEXT_LOST_WEBGL)break;
    }
  }
  drain(state.before);
  return {
    interrupted:()=>state.lostAt.length>0,
    async finish(){
      // Leave the final animation callback before waiting on submitted work.
      await new Promise(resolve=>setTimeout(resolve,0));
      const start=performance.now();
      if(!gl.isContextLost())gl.finish();
      drain(state.after);
      state.finalCheckMs=performance.now()-start;
      state.contextLost=gl.isContextLost()||state.lostAt.length>0||
        state.before.includes(gl.CONTEXT_LOST_WEBGL)||state.after.includes(gl.CONTEXT_LOST_WEBGL);
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',restored);
      return state;
    }
  };
}

function sampleFrame(actors,i,step){
  const frame=actors[i].observe();
  return {i,step,bones:structuredClone(frame.modeling.bones),pose:{...frame.pose}};
}

function endState(frame){
  // Workers transfer the resolved slots and order keys, not the original track tables.
  const {properties,activeBones,slots,slotTints,outfitStack}=frame.modeling;
  return JSON.stringify([activeBones,slots,slotTints,outfitStack,properties.orders]);
}

function comparePose(sample,ref){
  const bones=ref.modeling.bones;
  if(Object.keys(sample.bones).length!==Object.keys(bones).length||Object.keys(sample.pose).length!==Object.keys(ref.pose).length)
    throw Error('重放骨架或参数数量不符');
  let matrix=0,pose=0;
  for(const [id,m] of Object.entries(sample.bones)){
    const b=bones[id];
    if(b?.length!==m.length)throw Error('重放骨矩阵缺失 '+id);
    matrix=Math.max(matrix,...m.map((v,j)=>Math.abs(v-b[j])));
  }
  for(const [id,v] of Object.entries(sample.pose))pose=Math.max(pose,Math.abs(v-ref.pose[id]));
  if(!Number.isFinite(matrix+pose))throw Error('对照帧出现无效值或参数缺失');
  return {matrix,pose};
}

async function measureBatch([count,duration,fps,stagger,full,workers,profile,loop,fixedHz,playbackMode]){
  const {actors,createBatch,createParallelBatch,gridCell,createInstance,model}=svgLive2D,host=document.getElementById('stage');
  document.getElementById('toggle').click();actors.splice(0).forEach(a=>a.dispose());
  if(full)host.style.cssText='position:fixed;inset:0;height:100vh;width:100vw';
  const now=()=>performance.now(),next=()=>new Promise(r=>requestAnimationFrame(r)),heap=()=>performance.memory?.usedJSHeapSize??0;
  const phase=i=>stagger?i*model.animation.duration/count:0;
  const delta=ms=>fixedHz?1/fixedHz:ms/1000;
  const target=fixedHz&&Math.max(1,Math.round(duration*fixedHz));
  const sampleIndices=[...new Set([0,Math.floor(count/2),count-1])],events=Array(count).fill(0);
  const indices=playbackMode?Array.from(events.keys()):sampleIndices;
  const timelines=new Map(indices.map(i=>[i,[]]));
  const intervals=[],cpu=[],checks=[],parts={};
  const eventKey=(step,e)=>[step,e.id,e.elapsed,e.clip,e.layer];
  const mount=async(measure=false)=>{
    const renderer=workers?await createParallelBatch(model,{host,workers,profile}):await createBatch(model,{host,profile});
    for(let i=0;i<count;i++){
      const onEvent=measure?e=>{events[i]++;timelines.get(i)?.push(eventKey(intervals.length,e));}:undefined;
      const actor=renderer.add({rect:gridCell(i,count),onEvent});
      if(loop)actor.setLoop(true);
      actor.update(phase(i));actors.push(actor);
    }
    if(workers)await renderer.update(0);else renderer.render();
    return renderer;
  };
  const release=b=>{actors.splice(0).forEach(a=>a.dispose());b.dispose();if(host.childElementCount)throw Error('宿主有残留节点');};
  let start=now(),batch=await mount(true);
  await next();let priorStamp=await next();
  const firstMs=now()-start,gl=batch.canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
  const adapter=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),samples=gl.getParameter(gl.SAMPLES);
  let maxError=0,maxPoseError=0,peak=heap(),minDistinct=count,minPlayheads=count,maxDraws=0,errors=0,updates=0;
  function clocks(){
    minDistinct=Math.min(minDistinct,new Set(actors.map(a=>a.elapsed)).size);
    minPlayheads=Math.min(minPlayheads,new Set(actors.map(a=>a.time)).size);
  }
  let vertexUploads=0,fullVertices=0,geometryUploads=0,eyeUploads=0,peakEyeUpload=0,eyeUploadFrames=0,previous;
  const delays=[];
  let inspection;
  const monitor=playbackMode&&watchContext(gl,()=>cpu.length);
  start=now();let last=start,finished=start;
  do{
    const stamp=await next(),t=now(),elapsed=t-last,dt=delta(elapsed);
    intervals.push(elapsed);
    const stats=workers?await batch.update(dt):batch.update(dt);
    const updateMs=now()-t;
    // A missed interval contains the previous update, not the one we just timed.
    if(elapsed>1000/fps){
      const row=[cpu.length,t-start,elapsed,cpu.at(-1)??0,finished-last,stamp-priorStamp,t-stamp];
      if(previous)row.push({phases:previous.timings,geometryUploadBytes:previous.uploadBytes,
        eyeUploadBytes:previous.eyeUploadBytes,inspection});
      delays.push(row);
    }
    inspection=undefined;
    cpu.push(updateMs);
    if(monitor&&(stats.contextLost||monitor.interrupted()))break;
    if(stats.contextLost)throw Error('画布上下文丢失');
    if(profile){
      previous=stats;
      for(const [name,value] of Object.entries(stats.timings)){
        if(!Number.isFinite(value)||value<0)throw Error('计时无效 '+name);
        (parts[name]??=[]).push(value);
      }
    }
    maxDraws=Math.max(maxDraws,stats.drawCalls);updates+=stats.count;
    eyeUploads+=stats.eyeUploadBytes??0;peakEyeUpload=Math.max(peakEyeUpload,stats.eyeUploadBytes??0);
    if(stats.eyeUploadBytes)eyeUploadFrames++;
    vertexUploads+=stats.vertexUploadBytes;fullVertices+=stats.fullVertexBytes;geometryUploads+=stats.uploadBytes;
    if(cpu.length%60===0||cpu.length===target){
      const snapshot=profile&&now();
      peak=Math.max(peak,heap());
      checks.push(sampleFrame(actors,sampleIndices[checks.length%sampleIndices.length],cpu.length));
      clocks();
      const query=profile&&now();
      if(!playbackMode&&gl.getError()!==gl.NO_ERROR)errors++;
      if(profile){
        inspection={snapshotMs:query-snapshot};
        if(!playbackMode)inspection.glCheckMs=now()-query;
      }
    }
    last=t;priorStamp=stamp;finished=now();
  }while(fixedHz?cpu.length<target:finished-start<duration*1000);
  const seconds=(now()-start)/1000,stats=batch.stats;
  const glStatus=monitor?await monitor.finish():null;
  if(glStatus){
    errors=glStatus.before.length+glStatus.after.length;
    if(glStatus.contextLost){
      release(batch);
      return {count,seconds,delays,frames:cpu.length,adapter,glErrors:errors,glStatus,
        failure:'画布上下文丢失',remainingNodes:host.childElementCount};
    }
  }
  clocks();
  const terminal=playbackMode?actors.map((actor,i)=>{
    const frame=actor.observe();
    return {i,step:cpu.length,bones:frame.modeling.bones,pose:frame.pose,elapsed:actor.elapsed,state:endState(frame)};
  }):null;
  const playback={duration:model.animation.duration,loop:!!loop||model.animation.loop!==false,
    minDistinctPlayheads:minPlayheads,endTimes:indices.map(i=>actors[i].time)};
  if(fixedHz)Object.assign(playback,{fixedHz,simulatedSeconds:cpu.length/fixedHz});
  if(profile)delete stats.timings;
  release(batch);
  // Replay the actual input intervals, outside the measured window. Large
  // jumps between sparse checks would reset a spring instead of advancing it.
  function replay(index,position){
    let step=0;
    const actual=[],probe=createInstance(model,{onEvent:e=>actual.push(eventKey(step,e))});
    try{
      if(loop)probe.setLoop(true);
      let ref=probe.update(phase(index));
      function compare(record){
        while(step<record.step)ref=probe.update(delta(intervals[step++]));
        const diff=comparePose(record,ref);
        maxError=Math.max(maxError,diff.matrix);
        maxPoseError=Math.max(maxPoseError,diff.pose);
      }
      for(const record of checks)if(record.i===index)compare(record);
      if(terminal){
        const last=terminal[index];
        compare(last);
        if(probe.elapsed!==last.elapsed||endState(ref)!==last.state)throw Error('终局激活骨、插槽、绘序键或累计时间不符 '+index);
      }else while(step<intervals.length)probe.update(delta(intervals[step++]));
      if(probe.time!==playback.endTimes[position])throw Error('重放主轴时间不符 '+index);
      if(JSON.stringify(actual)!==JSON.stringify(timelines.get(index)))throw Error('重放事件时刻或顺序不符 '+index);
    }finally{probe.dispose();}
  }
  const replayStart=now();
  indices.forEach(replay);
  const replayMs=now()-replayStart;
  if(fixedHz){
    const traces=sampleIndices.map(i=>[i,timelines.get(i)]);
    const times=sampleIndices.map(i=>playback.endTimes[indices.indexOf(i)]);
    const raw=new TextEncoder().encode(JSON.stringify([checks,traces,events,times]));
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',raw));
    playback.samplesSHA256=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
  }
  const percentile=(a,p)=>a.sort((x,y)=>x-y)[Math.ceil(p*a.length)-1];
  const p95Ms=percentile(intervals,.95),p95UpdateMs=percentile(cpu,.95);
  if(profile)stats.phases=Object.fromEntries(Object.entries(parts).map(([name,values])=>[name,{
    mean:values.reduce((a,b)=>a+b,0)/values.length,p50:percentile(values,.5),p95:percentile(values,.95),p99:percentile(values,.99)
  }]));
  const reload=now();batch=await mount();const reloadMs=now()-reload;release(batch);
  const verification=playbackMode?{glStatus,terminalChecks:terminal.length,replayUpdates:intervals.length*indices.length,
    replayMs,...(errors||maxError||maxPoseError?{failure:'GL 错误或重放差异'}:{})}:{};
  return {count,seconds,firstMs,delays,...verification,frames:cpu.length,updates,meanFps:cpu.length/seconds,p95Ms,p99Ms:percentile(intervals,.99),
    p95UpdateMs,budgetMet:p95Ms<=1000/fps,peakJSBytes:peak,adapter,samples,maxDraws,...stats,glErrors:errors,
    ...(stats.eyeUploadBytes!=null?{peakEyeUpload,eyeUploadFrames,meanEyeUpload:eyeUploads/cpu.length}:{}),
    meanGeometryUploadBytes:geometryUploads/cpu.length,meanVertexUploadBytes:vertexUploads/cpu.length,
    meanFullVertexBytes:fullVertices/cpu.length,vertexUploadFraction:fullVertices?vertexUploads/fullVertices:0,
    minDistinctClocks:minDistinct,playback,maxMatrixDifference:maxError,maxPoseDifference:maxPoseError,
    replayIndices:indices,comparisonCount:checks.length,eventCounts:events,replayedEvents:indices.reduce((s,i)=>s+events[i],0),reloadMs,remainingNodes:host.childElementCount};
}
