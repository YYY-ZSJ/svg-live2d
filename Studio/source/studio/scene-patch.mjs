import {isDeepStrictEqual as same} from 'node:util';
import {actorModel} from './scene-model.mjs';
import {actorVoices} from './scene-actor-edit.mjs';
import {sceneSample} from './scene-audio.mjs';
import {captionDefaults} from './scene-captions.mjs';
import {overlap,shotRanges,totalFrames} from './scene-sequence.mjs';

const rangeLimit=8;

function merge(spans,why){
  const rows=[];
  for(const [start,end] of spans.sort((a,b)=>a[0]-b[0])){
    const last=rows.at(-1);
    if(last&&start<=last[1])last[1]=Math.max(last[1],end);
    else rows.push([start,end]);
  }
  if(rows.length<=rangeLimit)return rows;
  why.add('超过 '+rangeLimit+' 段，合并首尾之间的空隙');
  return [[rows[0][0],rows.at(-1)[1]]];
}

// Compare the effective appearance, including the transient scene layer.
// IDs, editor history and a volume-only edit do not change the drawing.
function appearance(film,item){
  const model=actorModel(film,item),{view,source,pose,rig,animation,resources}=model;
  const {layers=[],clips=[],...master}=animation;
  const clock=[item.offset,item.rate,item.loop];
  const voices=item.volume?actorVoices(model).filter(([l])=>l.enabled&&!l.muted&&l.weight&&l.volume!==0):[];
  const images=Object.fromEntries(Object.entries(resources??{}).filter(([,r])=>!/^audio\//i.test(r.mime)));
  const visualLayers=layers.map(({volume,pan,muted,...rest})=>rest);
  const motion=clips.map(({performance,...rest})=>rest);
  return {
    video:[clock,item.keys,item.mirror,view,source.svg,pose,rig,images,master,visualLayers,motion],
    audio:voices.length?[clock,item.volume,animation.duration,voices]:null
  };
}

function tracks(film,shot={audio:film.music,captions:film.captions}){
  const video=[],voices=[];
  for(const actor of shot.actors??[]){
    const {start,end}=actor,role=appearance(film,actor);
    video.push({start,end,data:role.video});
    if(role.audio)voices.push({start,end,data:role.audio});
  }
  const style={...captionDefaults,...film.captionStyle};
  const captions=(shot.captions??[]).map(c=>({...c,style}));
  const sounds=shot.audio.filter(c=>c.volume).map(({sound,...cue})=>({...cue,data:film.sounds.find(s=>s.id===sound).data}));
  return {video,voices,captions,sounds};
}

function background(film,shot){
  const group=film.groups.find(g=>g.id===shot.background);
  return group&&[group.color,group.layers.map(({name,...layer})=>layer)];
}

// Keep ordering (overlapping drawings and sounds depend on it). A single
// insertion must not invalidate the unchanged entries that follow it.
function differences(a,b,add){
  let n=a.length,m=b.length;
  if(n!==m)while(n&&m&&same(a[n-1],b[m-1])){n--;m--;}
  for(let i=0;i<Math.max(n,m);i++){
    if(i<n&&i<m&&same(a[i],b[i]))continue;
    if(i<n)add(a[i]);
    if(i<m)add(b[i]);
  }
}

function patchRanges(video,audio,fps,why,replace){
  const samples=span=>span.map(frame=>{
    const n=sceneSample(frame,fps);
    if(!Number.isSafeInteger(n))throw Error('影片范围超出采样精度');
    return n;
  });
  const frames=merge([...video,...audio],why);
  const ranges=frames.map(span=>({start:span[0],end:span[1],samples:samples(span)}));
  return {video,audio,...audio.length&&!same(audio,frames)&&{audioSamples:audio.map(samples)},
    ranges,...replace&&{replace:true},why:[...why]};
}

export function scenePatch(before,after){
  const {fps}=after,total=totalFrames(after),why=new Set(),video=[],audio=[];
  if(!Number.isSafeInteger(total))throw Error('影片总帧数超出安全范围');
  const structure=m=>m.shots.map(s=>[s.frames,overlap(s)]);
  if(before.fps!==fps||!same(structure(before),structure(after))){
    why.add('帧率、切点或重叠长度变化，整片替换');
    return patchRanges([[0,total]],[[0,total]],fps,why,true);
  }
  const resized=before.width!==after.width||before.height!==after.height;
  if(resized){video.push([0,total]);why.add('画幅变化，整片换画');}
  function timed(a,b,start){
    const include=(out,reason)=>row=>{
      out.push([start+row.start,start+row.end]);why.add(reason);
    };
    differences(a.captions,b.captions,include(video,'字幕含独立文件'));
    differences(a.sounds,b.sounds,include(audio,'声音片段'));
    differences(a.video,b.video,include(video,'完整出场含惯性'));
    differences(a.voices,b.voices,include(audio,'演员原声'));
  }
  timed(tracks(before),tracks(after),0);
  for(const {index,shot,start,end} of shotRanges(after)){
    const prior=before.shots[index];
    if(!same(prior.camera,shot.camera)||!same(background(before,prior),background(after,shot))){
      video.push([start,end]);why.add('镜头或背景按整幕');
    }
    if(prior.transition?.kind!==shot.transition?.kind){
      video.push([start,start+overlap(shot)]);why.add('转场');
    }
    timed(tracks(before,prior),tracks(after,shot),start);
  }
  return patchRanges(merge(video,why),merge(audio,why),fps,why,resized);
}
