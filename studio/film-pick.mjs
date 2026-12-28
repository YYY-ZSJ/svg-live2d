const quote=value=>"'"+value.replaceAll("'","''")+"'";
const limit=24;

// Object-fit letterboxing never corresponds to a point in the exported frame.
function viewport(video,film){
  const box=video.getBoundingClientRect();
  const scale=Math.min(box.width/film.width,box.height/film.height);
  return {scale,x:box.x+(box.width-film.width*scale)/2,y:box.y+(box.height-film.height*scale)/2};
}

export function pickCommand(cli,film,index,points,details,impact=false){
  const frame=film.byFrame?index:[index,film.rate];
  const pick={frame,pixels:[film.width,film.height],points};
  if(film.view)pick.view=film.view;
  if(film.byFrame&&points.length>1)pick.detail='table';
  if(details)pick[film.byFrame?'hit':'weights']=true;
  if(film.byFrame&&impact)pick.impact=true;
  const arg=film.byFrame?{source:film.project,focus:{pick}}:pick;
  const operation=film.byFrame?'scene-plan -':'ai '+quote(film.project)+' pick -';
  return quote(JSON.stringify(arg))+' | node '+quote(cli)+' '+operation;
}

export function filmPick(get,video,cli){
  const button=get('pick'),panel=get('sample'),output=get('command'),copy=get('copy');
  const marks=get('marks'),points=[],undo=get('undoPoint'),details=get('pickDetail');
  const impact=get('pickImpact');
  let film,index;
  function display(){
    if(panel.hidden)return;
    undo.disabled=copy.disabled=!points.length;
    copy.textContent='复制命令';
    output.value=points.length?pickCommand(cli,film,index,points,details.checked,impact.checked):'';
    get('sampleTitle').textContent='F'+index+' · '+points.length+' / '+limit+' 点';
  }
  function place(){
    marks.replaceChildren();
    if(!points.length)return;
    const view=viewport(video,film),box=marks.getBoundingClientRect();
    for(const [i,[x,y]] of points.entries()){
      const marker=document.createElement('span');
      marker.textContent=i+1;
      marker.style.left=view.x-box.x+(x+.5)*view.scale+'px';
      marker.style.top=view.y-box.y+(y+.5)*view.scale+'px';
      marks.append(marker);
    }
  }
  function enable(on){
    if(on)video.pause();
    panel.hidden=marks.hidden=!on;
    button.setAttribute('aria-pressed',on);
    button.textContent=on?'结束取点':film.byFrame?'查演员':'查绘片';
    video.classList.toggle('picking',on);
    display();
    place();
  }
  button.onclick=()=>enable(panel.hidden);
  details.onchange=impact.onchange=display;
  undo.onclick=()=>{points.pop();display();place();};
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(output.value);
      copy.textContent='已复制';
    }catch{
      output.select();
      copy.textContent='请手动复制';
    }
  };
  new ResizeObserver(()=>{if(!panel.hidden)place();}).observe(video);
  video.addEventListener('play',()=>{if(!panel.hidden)enable(false);});
  return {
    open(item){
      film=item;
      points.length=0;
      enable(false);
      button.hidden=!cli;
      details.checked=impact.checked=false;
      impact.parentElement.hidden=!film.byFrame;
      get('detailLabel').textContent=film.byFrame?'同时查绘片':'同时查骨权重';
    },
    frame(i){index=i;display();},
    hit(event){
      if(panel.hidden)return false;
      if(points.length<limit){
        const {x,y,scale}=viewport(video,film);
        const a=Math.floor((event.clientX-x)/scale),b=Math.floor((event.clientY-y)/scale);
        if(a>=0&&b>=0&&a<film.width&&b<film.height){
          points.push([a,b]);
          display();
          place();
        }
      }
      return true;
    }
  };
}