// The visible half-open interval is independent of the playback/export range.
export function frameWindow(){
  let count=1,start=0,span=1;
  function set(first,length){
    span=Math.min(count,Math.max(1,Math.round(length)));
    start=Math.max(0,Math.min(count-span,Math.round(first)));
  }
  function contains(frame){return frame>=start&&frame<start+span;}
  return {
    get start(){return start;},
    get end(){return start+span;},
    get span(){return span;},
    get count(){return count;},
    reset(total){count=total;set(0,count);},
    pan(first){set(first,span);},
    fit([a,b]){set(a,b-a);},
    zoom(factor,u){
      u=Math.max(0,Math.min(u,1-Number.EPSILON));
      const next=Math.max(1,Math.min(count,Math.round(span*factor)));
      set(start+Math.floor(u*span)-Math.floor(u*next),next);
    },
    contains,
    at(u){return start+Math.max(0,Math.min(span-1,Math.floor(u*span)));},
    fraction(frame){return (frame+.5-start)/span;},
    follow(frame){
      if(contains(frame))return false;
      set(frame===start-1?frame-span+1:frame,span);
      return true;
    }
  };
}

export function sceneRuler(host,redraw){
  const byId=id=>document.getElementById(id);
  const view=frameWindow(),slider=byId('panTime'),info=byId('viewTime');
  let frame=0,range=[0,1];
  function zoom(factor,u=view.contains(frame)?view.fraction(frame):.5){
    view.zoom(factor,u);redraw();
  }
  byId('zoomIn').onclick=()=>zoom(.5);
  byId('zoomOut').onclick=()=>zoom(2);
  byId('fitRange').onclick=()=>{view.fit(range);redraw();};
  byId('fitFilm').onclick=()=>{view.reset(view.count);redraw();};
  slider.oninput=()=>{view.pan(slider.valueAsNumber);redraw();};
  const position=e=>Math.max(0,Math.min(1,(e.clientX-host.getBoundingClientRect().left)/host.clientWidth));
  host.onwheel=e=>{
    if(e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){
      const step=Math.max(1,Math.round(view.span/8));
      view.pan(view.start+Math.sign(e.deltaX||e.deltaY)*step);redraw();
    }else if(e.deltaY)zoom(e.deltaY>0?2:.5,position(e));
  };
  function update(count,selection){
    if(count!==view.count)view.reset(count);
    range=selection;
    slider.max=count-view.span;slider.value=view.start;
    slider.disabled=byId('zoomOut').disabled=byId('fitFilm').disabled=count===view.span;
    byId('zoomIn').disabled=view.span===1;
    const label=view.start+'–'+(view.end-1);
    info.textContent=label;info.title='可见帧 '+label;
    slider.setAttribute('aria-valuetext',info.title);
  }
  function mark(next){
    if(next===frame)return;
    frame=next;
    return frame<view.count&&view.follow(frame);
  }
  return {view,mark,position,update};
}
