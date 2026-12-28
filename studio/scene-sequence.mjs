// Each incoming transition borrows its first frames from the tail of the previous shot.
export const overlap=shot=>shot?.transition?.frames??0;

export function shotStart(film,index){
  let start=0;
  for(let i=0;i<index;i++)start+=film.shots[i].frames-overlap(film.shots[i+1]);
  return start;
}
export const totalFrames=film=>shotStart(film,film.shots.length);

export function* shotRanges(film){
  let end=0;
  for(const [index,shot] of film.shots.entries()){
    const start=end-overlap(shot);
    end=start+shot.frames;
    yield {index,shot,start,end};
  }
}

export function checkTransitions(shots){
  for(const [i,shot] of shots.entries()){
    const t=shot.transition;
    if(!t)continue;
    if(!i||!['dissolve','wipe-left','wipe-right'].includes(t.kind)||!Number.isInteger(t.frames)||t.frames<=0)
      throw Error('转场需要前一幕、有效的方式与正整数帧数');
    const prev=shots[i-1];
    if(t.frames>=Math.min(shot.frames,prev.frames)||overlap(prev)+t.frames>prev.frames)
      throw Error(shot.name+' 的转场超过可用帧数，不能完全盖住一幕或同时叠三幕');
  }
}

export function locate(film,frame,focus){
  if(!Number.isInteger(frame)||frame<0)throw Error('需要非负帧号');
  let start=0;
  for(const [index,shot] of film.shots.entries()){
    const next=start+shot.frames-overlap(film.shots[index+1]);
    if(frame>=next){start=next;continue;}
    const local=frame-start,current={shot,index,start,local};
    if(local>=overlap(shot))return current;
    const prior=film.shots[index-1],first=start+overlap(shot)-prior.frames;
    const previous={shot:prior,index:index-1,start:first,local:frame-first};
    const u=(local+.5)/overlap(shot);
    const blend={previous,current,kind:shot.transition.kind,u};
    return {...(focus===index-1?previous:current),blend};
  }
  throw Error('帧号超出影片');
}

// The same premultiplied weights and half-open pixel regions drive DOM and export.
export function passesAt(at,width){
  if(!at.blend)return [{...at,weight:1,left:0,right:width}];
  const {current,previous,kind,u}=at.blend;
  if(kind==='dissolve')return [
    {...previous,weight:1-u,left:0,right:width},{...current,weight:u,left:0,right:width}
  ];
  const toRight=kind==='wipe-right',edge=Math.round(width*(toRight?u:1-u));
  return [{...previous,weight:1,left:toRight?edge:0,right:toRight?width:edge},
          {...current,weight:1,left:toRight?0:edge,right:toRight?edge:width}];
}
