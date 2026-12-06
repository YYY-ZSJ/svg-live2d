import {footStackCandidates} from './footwear-stack.mjs';
import {restImage} from './structure-rest-image.mjs';
import {element} from './svg-dom.mjs';
import {unionBounds} from './vector-layout-geometry.mjs';

export function mountFootStack(host,{model,preview,dispatch,notify}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>同侧鞋面共用踝轴</summary><label>归属<select data-shoe-side><option value="right">角色右脚</option><option value="left">角色左脚</option></select></label><output></output><div data-paints></div><label>复核意见<input data-shoe-note placeholder="核对鞋面、阴影和鞋底的归属"></label><button data-shoe-preview>预览所选绘片绑定</button><button data-shoe-apply>绑定到同一踝轴</button>';
  host.append(panel);
  const q=k=>panel.querySelector(k),side=q('[data-shoe-side]'),paints=q('[data-paints]');
  const stage=element('svg',{width:'100%',height:140,'aria-label':'原画鞋面与所指绘片范围'});
  paints.before(stage);
  let last,candidates=[],current,boxes=new Map();
  function draw(id){
    const box=boxes.get(id),axis=candidates.find(p=>p.id===id)?.axis;
    stage.querySelectorAll('[data-selected]').forEach(el=>el.remove());
    if(!axis||!box)return;
    const [x,y,u,v]=box,style={'data-selected':'','vector-effect':'non-scaling-stroke',fill:'none',stroke:'#1564ae','stroke-width':1.5};
    stage.append(element('rect',{...style,x,y,width:u-x,height:v-y}),element('line',{...style,x1:axis.root[0],y1:axis.root[1],x2:axis.tip[0],y2:axis.tip[1]}));
  }
  function refresh(){
    const m=model();panel.hidden=!m.structure?.footwearReview;
    if(!panel.open||panel.hidden)return;
    const key=side.value+'/'+m.revision;
    if(key===last)return;
    const kept=new Set([...paints.querySelectorAll(':checked')].map(i=>i.value));
    candidates=footStackCandidates(m,side.value);last=key;paints.replaceChildren();stage.replaceChildren();
    const sourceParts=new Map(m.structure.parts.map(p=>[p.id,p]));boxes=new Map(candidates.map(p=>[p.id,sourceParts.get(p.id)?.bounds]));
    const bounds=[...boxes.values()].filter(Boolean),shown=bounds.length>0;
    stage.style.display=shown?'':'none';
    if(shown){
      const [x,y,w,h]=m.view,[lx,ly,rx,ry]=unionBounds([...bounds,...candidates.map(p=>[...p.axis.root,...p.axis.root])]);
      const pad=Math.max(rx-lx,ry-ly,1)*.08;stage.setAttribute('viewBox',[lx-pad,ly-pad,rx-lx+2*pad,ry-ly+2*pad].join(' '));
      stage.append(element('image',{x,y,width:w,height:h,href:restImage(m),preserveAspectRatio:'none'}));
    }
    q('output').textContent=candidates.length?'勾选经原画确认属于同一只鞋的绘片。':'当前没有具备同侧证据和已确认踝点的绘片。';
    for(const p of candidates){
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.value=p.id;input.checked=kept.has(p.id);label.append(input,document.createTextNode(p.target));paints.append(label);
      input.onfocus=label.onmouseenter=()=>{current=p.id;draw(current);};
    }
    if(candidates.length)draw(candidates.some(p=>p.id===current)?current:candidates[0].id);
  }
  function selected(){return [...paints.querySelectorAll(':checked')].map(i=>i.value);}
  side.onchange=panel.ontoggle=refresh;
  for(const [name,act] of [['preview',preview],['apply',dispatch]])q('[data-shoe-'+name+']').onclick=async()=>{
    try{await act({op:'structure.bindFootStack',side:side.value,parts:selected(),note:q('[data-shoe-note]').value});refresh();}
    catch(e){notify(e.message);}
  };
  return refresh;
}
