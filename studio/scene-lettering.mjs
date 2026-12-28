import {captionDefaults,captionSpans} from './scene-captions.mjs';

function fitLines(ctx,text,width){
  const lines=[];
  const words=new Intl.Segmenter(undefined,{granularity:'word'});
  const chars=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  const fits=s=>ctx.measureText(s).width<=width;
  for(const paragraph of text.split('\n')){
    let line='';
    function append(part){
      if(line&&!fits(line+part)){lines.push(line.trimEnd());line='';}
      line+=line?part:part.trimStart();
    }
    for(const {segment} of words.segment(paragraph)){
      if(fits(segment))append(segment);
      else for(const char of chars.segment(segment))append(char.segment);
    }
    if(line)lines.push(line.trimEnd());
  }
  return lines;
}

function letter(ctx,text,style,{width,height}){
  const size=style.size*height/100;
  ctx.save();
  ctx.font='600 '+size+'px "Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  const lines=fitLines(ctx,text,width*.86),dy=size*1.34;
  const w=Math.max(...lines.map(line=>ctx.measureText(line).width))+size,h=dy*lines.length+size*.24;
  const scale=Math.min(1,width*.94/w,height*.88/h);
  const margin=height*.06+h*scale/2;
  const y=style.position==='top'?margin:style.position==='bottom'?height-margin:height/2;
  ctx.translate(width/2,y);ctx.scale(scale,scale);
  if(style.box){
    ctx.fillStyle='rgba(9,16,32,.76)';
    ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,size*.24);ctx.fill();
  }
  ctx.fillStyle=style.color;ctx.strokeStyle='#111725';ctx.lineWidth=size*(style.box ? .05 : .12);
  for(const [i,line] of lines.entries()){
    const baseline=(i-(lines.length-1)/2)*dy;
    ctx.strokeText(line,0,baseline);ctx.fillText(line,0,baseline);
  }
  ctx.restore();
}

// The same transparent canvas is shown in the preview and composited above the finished shots.
export function lettering(host,film){
  const style={...captionDefaults,...film.captionStyle};
  if(!style.visible)return;
  const rows=captionSpans(film);
  if(!rows.length)return;
  const canvas=document.createElement('canvas');
  canvas.width=film.width;canvas.height=film.height;
  canvas.style.cssText='position:absolute;inset:0;z-index:1';
  host.append(canvas);
  const ctx=canvas.getContext('2d');
  let shown='';
  function draw(frame){
    let low=0,high=rows.length;
    while(low<high){
      const mid=Math.floor((low+high)/2);
      if(rows[mid].end<=frame)low=mid+1;else high=mid;
    }
    const row=rows[low],text=row&&row.start<=frame?row.text:'';
    if(text===shown)return;
    ctx.clearRect(0,0,film.width,film.height);
    if(text)letter(ctx,text,style,film);
    shown=text;
    canvas.setAttribute('aria-label',text);
  }
  function paint(output,samples){
    if(!shown)return;
    if(samples>1)letter(output,shown,style,film);
    else output.drawImage(canvas,0,0);
  }
  return {draw,paint};
}
