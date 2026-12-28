import {lidReading,summarizeLid,validateLids} from './audit-lid.mjs';
import {colorDelta,colorThreshold} from './display-delta.mjs';
import {sampleSize} from './export-raster.mjs';
import {walk} from './document-read.mjs';

function invalid(key,message){
  const at='audit.watch'+key;
  throw Object.assign(Error(at+' '+message),{at});
}

export function watchPlan(input,index,model){
  if(input===undefined)return;
  if(!input||typeof input!=='object'||Array.isArray(input))invalid('','需要对象');
  for(const key of Object.keys(input))if(!['ids','front','minPixels','maxLoss','pixels','lid'].includes(key))
    invalid('.'+key,'未识别的绘片检查字段');
  const {ids,front,minPixels,maxLoss,pixels}=input;
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)invalid('.ids','需要不重复的绘片列表');
  const exists=id=>typeof id==='string'&&!!id&&index.has(id);
  ids.forEach((id,i)=>{if(!exists(id))invalid('.ids['+i+']','找不到绘片 '+id);});
  if(front!==undefined){
    if(!exists(front))invalid('.front','找不到前景 '+front);
    const targets=new Set(ids);
    walk(index.get(front),n=>{
      if(targets.has(n[1].id))invalid('.front','前景不能包含目标 '+n[1].id);
    });
    for(const id of ids)walk(index.get(id),n=>{
      if(n[1].id===front)invalid('.front','前景不能在目标 '+id+' 内');
    });
  }
  if(minPixels!==undefined&&(!Number.isSafeInteger(minPixels)||minPixels<0))invalid('.minPixels','需要非负整数');
  if(maxLoss!==undefined&&(!front||!Number.isFinite(maxLoss)||maxLoss<0||maxLoss>1))
    invalid('.maxLoss','需要指定 front，范围为 0 至 1');
  if(pixels!==undefined){
    if(!Array.isArray(pixels)||pixels.length!==2)invalid('.pixels','需要 [宽,高]');
    try{sampleSize(...pixels);}catch(e){invalid('.pixels',e.message);}
  }
  if(input.lid!==undefined)validateLids(input,index,model,invalid);
  return input;
}

// Reuse one rendered pose. Suppress a drawing only on a detached snapshot.
// Opacity keeps bounds and sibling layout intact. Restore even inline !important.
function omissionReader(frame){
  const scene=frame.snapshot(),serializer=new XMLSerializer();
  function drawing(id){
    const node=scene.getElementById(id);
    if(!node)throw Error('当前姿态找不到绘片 '+id);
    const holder=node.closest('[data-model-surface]');
    return holder?.getAttribute('data-model-surface')===id?holder:node;
  }
  return async (...omit)=>{
    const nodes=omit.map(drawing),styles=nodes.map(n=>n.getAttribute('style'));
    let source;
    try{
      for(const node of nodes)node.style.setProperty('opacity','0','important');
      source=serializer.serializeToString(scene);
    }finally{
      nodes.forEach((n,i)=>styles[i]===null?n.removeAttribute('style'):n.setAttribute('style',styles[i]));
    }
    const canvas=await frame.rasterize(source);
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  };
}

// Count the contribution to the final picture. With a front comparison, only
// charge losses at the same pixel. A new coloured edge cannot hide a loss elsewhere.
export function compareDrawing(full,without,width,clear,neither){
  let pixels=0,total=0,lost=0,left=width,top=Infinity,right=-1,bottom=-1;
  const a=new Uint32Array(full.buffer,full.byteOffset,full.length/4);
  const b=new Uint32Array(without.buffer,without.byteOffset,without.length/4);
  const c=clear&&new Uint32Array(clear.buffer,clear.byteOffset,clear.length/4);
  const d=neither&&new Uint32Array(neither.buffer,neither.byteOffset,neither.length/4);
  for(let i=0;i<a.length;i++){
    const visible=a[i]===b[i]?0:colorDelta(full,without,4*i);
    if(visible>colorThreshold)pixels++;
    if(!c||c[i]===d[i])continue;
    const available=colorDelta(clear,neither,4*i);
    if(available<=colorThreshold)continue;
    total+=available;
    if(available<=visible+colorThreshold)continue;
    lost+=available-visible;
    const x=i%width,y=Math.floor(i/width);
    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=y;
  }
  return {pixels,...c&&{loss:total?lost/total:null},...lost&&{box:[left,top,right-left+1,bottom-top+1]}};
}

export async function watchFrame(frame,{ids,front,minPixels,maxLoss,lid},record,probes){
  const read=omissionReader(frame),full=await read(),clear=front&&await read(front);
  record.watch=[];
  const count=async (...layers)=>compareDrawing(full,await read(...layers),frame.width).pixels;
  for(const [i,id] of ids.entries()){
    const observed=compareDrawing(full,await read(id),frame.width,clear,front&&await read(front,id));
    if(lid){
      const {backup}=probes[i];
      // Two identical overlapping strokes may each look redundant. Omit both
      // together to check their actual contribution through the handoff.
      const other=backup&&{backupPixels:await count(backup),coverage:await count(id,backup)};
      const r=lidReading(lid,probes[i],record.pose,{id,pixels:observed.pixels},other);
      observed.lid=r.lid;
      if(r.issue)record.issues.push(r.issue);
    }
    record.watch.push({id,...observed});
    const {pixels,loss}=observed;
    if(minPixels!==undefined&&pixels<minPixels)record.issues.push({code:'low-visibility',id,pixels,limit:minPixels,error:minPixels-pixels,unit:'px'});
    if(maxLoss===undefined)continue;
    if(loss===null)record.issues.push({code:'visibility-unmeasurable',id,front,error:null,unit:null,
      reason:'去掉前景后，该绘片也没有测到足够色差。请检查原画、透明度和取景'});
    else if(loss>maxLoss)record.issues.push({code:'front-loss',id,front,...observed,limit:maxLoss,error:loss-maxLoss,unit:'ratio'});
  }
}

export function watchSummary(plan,frames,size){
  const items=plan.ids.map((id,i)=>{
    const row={id};
    for(const frame of frames){
      const item=frame.watch?.[i];
      if(!item)continue;
      if(row.pixels===undefined||item.pixels<row.pixels){row.pixels=item.pixels;row.time=frame.time;}
      if(item.lid)summarizeLid(row,item,frame.time,plan.lid);
      if(item.loss===null)row.unmeasured=(row.unmeasured??0)+1;
      if(item.loss!=null&&item.loss>(row.loss??-1)){
        row.loss=item.loss;
        if(item.loss>0){row.lossTime=frame.time;row.box=item.box;}
      }
    }
    return row;
  });
  return {pixels:[size.width,size.height],...plan.front&&{front:plan.front},threshold:colorThreshold,items};
}
