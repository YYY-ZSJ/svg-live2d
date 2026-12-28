// A status describes the input at a saved pose, never the motion of the pose.
export const trackingStates=['idle','waiting','calibrating','tracked','missing'];

export function takeTracking(){
  const changes=[];
  let lastSource,tracked=false,saved=0,state;
  function mark(count){
    if(count>saved&&state&&changes.at(-1)?.state!==state)changes.push({index:count-1,state});
    saved=count;
  }
  return {
    observe(count,source,sample){
      if(source!==lastSource){lastSource=source;tracked=false;}
      if(sample.hasFace)tracked=true;
      if(source==='idle')state='idle';
      else if(sample.calibrating)state='calibrating';
      else if(sample.hasFace)state='tracked';
      else state=tracked?'missing':'waiting';
      mark(count);
    },
    attach(frames){
      mark(frames.length); // The recorder may keep a final pose between sampling ticks.
      for(const {index,state} of changes)frames[index].tracking=state;
    }
  };
}
