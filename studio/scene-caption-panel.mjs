import {captionDefaults,checkCaptionTrack,parseCaptions,subtitleFile} from './scene-captions.mjs';
import {totalFrames} from './scene-sequence.mjs';
import {download} from './scene-delivery.mjs';
import {choose} from './scene-input.mjs';

export function showCaptions(ctx,ui){
  const {state,film,at,edit,seek}=ctx;
  const {row,field,button,options,read,title,text}=ui;
  const synced=state.captionBus==='shot',anchor=synced?at.start:0;
  const focus=synced?at.index:null,frame=state.frame-anchor;
  const limit=synced?at.shot.frames:totalFrames(film);
  const cues=(synced?at.shot:film).captions??[];
  const index=cues.findIndex(c=>c.start<=frame&&frame<c.end);
  options('captionBus','时间基准',[['film','全片 · 固定在主时间线'],['shot','本幕 · 随分场移动']],state.captionBus,v=>{
    state.captionBus=v;ctx.refresh();
  });
  if(cues.length){
    const list=cues.map((c,i)=>[i,c.start+'–'+c.end+'  '+c.text.replaceAll('\n',' ')]);
    if(index<0)list.unshift([-1,'当前位置 · 新字幕']);
    options('captionList','定位到字幕入点',list,index,k=>{if(+k>=0)seek(anchor+cues[k].start,focus);});
  }
  const stop=Math.min(limit,frame+Math.round(2*film.fps),cues.find(c=>c.start>frame)?.start??limit);
  const cue=cues[index]??{start:frame,end:stop,text:''};
  row(field('字幕文字 · 支持换行','captionText',cue.text,'textarea'));
  row(field('入点 · 帧','capStart',cue.start),field('出点 · 不含','capEnd',cue.end));

  function update(rows,message,destination){
    rows.sort((a,b)=>a.start-b.start);
    // Validate before repainting the controls, so a typo never discards the current draft.
    checkCaptionTrack(rows,limit,'当前轨道');
    edit((f,shot)=>{
      (synced?shot:f).captions=rows;
      if(destination!==undefined){state.frame=anchor+destination;state.focus=focus;}
    },message);
  }
  const apply=button(index<0?'加入字幕':'应用字幕','putCaption',()=>{
    const {capStart:start,capEnd:end,captionText}=read('capStart','capEnd','captionText');
    const entries=cues.filter((_,i)=>i!==index);
    update([...entries,{start,end,text:captionText.trim()}],'已更新字幕',start);
  },'accent');
  if(index<0)row(apply);
  else row(apply,button('删除','deleteCaption',()=>update(cues.filter((_,i)=>i!==index),'已删除当前字幕')));
  row(button('导入 SRT / VTT','addCaptions',async()=>{
    const file=await choose('.srt,.vtt');if(!file)return;
    let source;
    try{source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
    catch{throw Error('请用 UTF-8 保存字幕文件');}
    const rows=parseCaptions(source,film.fps);
    update([...cues,...rows],'已加入 '+rows.length+' 句字幕',rows[0].start);
  }));
  text('点击空白帧可加下一句。导入按所选轨道起点计时，保留已有文字，同轨不能重叠。');

  title('全片字幕样式');
  const s={...captionDefaults,...film.captionStyle};
  row(field('位置','position',s.position,[['top','上方'],['middle','居中'],['bottom','下方']]),
      field('字高 · %','size',s.size),field('字色','color',s.color,'color'));
  row(field('底板','box',s.box,'checkbox'),field('画面内显示','visible',s.visible,'checkbox'),
    button('应用样式','styleCaptions',()=>edit(f=>{
      f.captionStyle=read('position','size','color','box','visible');
    },'已更新字幕样式')));
  title('导出选区字幕');
  text('取两轨在选区内的文字，时间从选区起点算起。关闭画面内显示后，仍可单独导出。');
  row(...['srt','vtt'].map(ext=>button(ext==='srt'?'SRT':'WebVTT','save-'+ext,()=>{
    const content=subtitleFile(film,ext,...state.range);
    download('film.'+ext,new Blob([content],{type:ext==='srt'?'text/plain;charset=utf-8':'text/vtt;charset=utf-8'}));
  })));
}
