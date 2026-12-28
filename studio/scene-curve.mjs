import {handles,curveValid} from './value-curve.mjs';
import {element} from './svg-dom.mjs';

const choices=[['smooth','缓入缓出'],['linear','线性'],['step','保持'],['inverseStep','立即跳转'],['custom','贝塞尔曲线']];
const names=['出点时间','出点进度','入点时间','入点进度'];
const left=14,span=222;

function chart(curve){
  const low=Math.min(-.3,curve[1],curve[3]),top=Math.max(1.3,curve[1],curve[3]);
  const point=(x,y)=>[left+x*span,10+100*(top-y)/(top-low)];
  return {point,value:y=>top-(y-10)*(top-low)/100};
}

function draw(svg,curve,map){
  const at=map.point,a=at(0,0),b=at(1,1),u=at(curve[0],curve[1]),v=at(curve[2],curve[3]);
  svg.replaceChildren(
    element('rect',{x:left,y:b[1],width:span,height:a[1]-b[1],fill:'#1d2c39'}),
    element('path',{d:'M'+u+'L'+a+'M'+v+'L'+b,stroke:'#98a9c1',fill:'none'}),
    element('path',{d:'M'+a+'C'+u+' '+v+' '+b,stroke:'#86e2cf','stroke-width':2,fill:'none'}));
  for(const [id,[cx,cy]] of [u,v].entries()){
    svg.append(element('circle',{cx,cy,r:6,'data-tip':id,fill:id?'#b8b0fa':'#ffe09f'}));
  }
}

export function sceneCurve(host,{field,row,read},value,curve){
  const menu=field('到下一键','curve',Array.isArray(curve)?'custom':curve,choices);
  row(field('透明度','opacity',value),menu);
  const box=document.createElement('div'),svg=element('svg',{viewBox:'0 0 250 120','aria-label':'段内时间与进度'});
  box.id='sceneCurve';box.append(svg);host.append(box);
  const initial=handles(curve)??handles('smooth');
  const inputs=names.map((label,i)=>field(label,'handle'+i,initial[i]));
  box.append(...inputs);
  const enabled=()=>read('curve').curve==='custom';
  const fields=inputs.map(n=>n.querySelector('input'));
  let map,drag;
  function refresh(){
    box.hidden=!enabled();
    if(box.hidden)return;
    const points=fields.map(n=>n.valueAsNumber);
    if(!curveValid(points)){svg.replaceChildren();return;}
    map=chart(points);draw(svg,points,map);
  }
  function move(e){
    if(drag?.id!==e.pointerId)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const x=Math.max(0,Math.min(1,(p.x-left)/span)),y=map.value(p.y);
    fields[drag.index].value=Number(x.toFixed(5));
    fields[drag.index+1].value=Number(y.toFixed(5));
    draw(svg,fields.map(n=>n.valueAsNumber),map);
  }
  svg.onpointerdown=e=>{
    const tip=e.target.getAttribute('data-tip');
    if(!e.isPrimary||e.button!==0||tip===null)return;
    drag={id:e.pointerId,index:2*Number(tip),rest:fields.map(n=>n.value)};
    svg.setPointerCapture(e.pointerId);e.preventDefault();
  };
  svg.onpointermove=move;
  svg.onpointerup=e=>{if(drag?.id===e.pointerId){drag=null;refresh();}};
  svg.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    fields.forEach((field,i)=>{field.value=drag.rest[i];});drag=null;refresh();
  };
  menu.onchange=box.oninput=refresh;refresh();
  return ()=>{
    if(!enabled())return read('curve').curve;
    const values=fields.map(n=>n.valueAsNumber);
    if(!curveValid(values))throw Error('请填写四个数值，时间手柄限制在 0 到 1，进度可以过冲');
    return values;
  };
}
