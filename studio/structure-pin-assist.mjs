import {importSvgFile} from './import-browser.mjs';
import {poseAxis} from './structure-pose-axis.mjs';
import {samplePaints} from './structure-pin-sample.mjs';
import {estimatePin,rankPaints} from './structure-pin-suggest.mjs';

const visibleCount=12;

export function pinAssist(panel,model,canvas,field,selection,update){
  const windowButton=field('window'),list=field('candidates'),estimate=field('estimate');
  const reverse=field('reverse'),place=field('place'),info=field('info');
  const pose=field('pose'),file=field('pose-file');
  let sample,region,pending,mode='axis';
  function arm(next){
    mode=next;canvas.setMode(mode);
    windowButton.setAttribute('aria-pressed',mode==='window');
    place.setAttribute('aria-pressed',mode==='root');
    windowButton.textContent=region?'清除范围':mode==='window'?'取消框选':'框选动作';
    if(mode==='window')info.textContent='在原稿上拖框，按可见面积与动作框的重合度选片';
    if(mode==='root')info.textContent='点一下新支点，保留绿色骨端';
    field('apply').disabled=mode!=='axis'||!selection().ready;
  }
  function sync(){
    pending?.abort();pending=null;
    const {target,axis}=selection();
    pose.disabled=false;estimate.disabled=!target;reverse.disabled=place.disabled=!axis;
    list.value=target??'';
    if(list.selectedIndex<0)list.selectedIndex=0;
    arm('axis');
  }
  function setRegion(box){
    region=box;canvas.setWindow(region);
    list.replaceChildren(new Option(box?'按重合度换片':'框选后可换片',''));
    list.disabled=!box;
  }
  function suggest(target){
    try{
      const axis=estimatePin(sample,target,{region,kind:field('kind').value});
      canvas.setAxis(axis);
    }catch(e){info.textContent=e.message;}
  }
  pose.onclick=()=>file.click();
  file.onchange=async()=>{
    const draft=file.files[0];file.value='';
    if(!draft)return;
    sync();
    const request=new AbortController();pending=request;
    pose.disabled=field('apply').disabled=true;
    info.textContent='正在核对另一姿态的同名绘片…';
    try{
      const next=await importSvgFile(draft);
      if(request.signal.aborted||!panel.open)return;
      const {targets,...axis}=poseAxis(model,next,selection().targets);
      pending=null;
      if(!selection().targets.length&&!canvas.select(targets,true))throw Error('自动选片失败，请先在原稿上选片');
      canvas.setAxis(axis);
    }catch(e){
      if(!request.signal.aborted)info.textContent=e.message+'。已保留原选择和轴';
    }finally{if(pending===request)sync();}
  };
  async function analyze(box){
    sync();
    const request=new AbortController();pending=request;
    estimate.disabled=true;field('apply').disabled=true;
    info.textContent='正在从原稿读取可见绘片…';
    try{
      const result=sample??await samplePaints(model,{signal:request.signal});
      if(request.signal.aborted||!panel.open)return;
      pending=null;sample=result;
      if(box){
        const rows=rankPaints(sample,box).slice(0,visibleCount);
        if(!rows.length)throw Error('框内没有清晰可见的绘片，请放大范围或点选');
        setRegion(box);
        for(const row of rows){
          const outside=row.outside?' · 跨框 '+Math.round(100*row.outside/(row.inside+row.outside))+'%':'';
          list.add(new Option(row.id+' · '+row.inside+' 像素'+outside,row.id));
        }
        canvas.select(rows[0].id,true);
      }
      suggest(selection().target);
    }catch(e){
      if(!request.signal.aborted)info.textContent=e.message;
    }finally{if(pending===request||!pending)sync();}
  }
  windowButton.onclick=()=>{
    if(region){setRegion(null);update();}
    else if(mode==='window')update();
    else {sync();arm('window');}
  };
  list.onchange=()=>{if(list.value&&canvas.select(list.value,true))suggest(list.value);else sync();};
  estimate.onclick=()=>analyze();
  reverse.onclick=()=>{
    const {axis}=selection();
    canvas.setAxis({root:axis.tip,tip:axis.root});
  };
  place.onclick=()=>{if(mode==='root')update();else{sync();arm('root');}};
  panel.addEventListener('close',()=>pending?.abort(),{once:true});
  setRegion(null);
  return {sync,analyze};
}
