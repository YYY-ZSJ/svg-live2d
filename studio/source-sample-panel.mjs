import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {addPaintWitnesses} from './paint-witness-panel.mjs';

const labels={'source-empty':'原画完全透明','paint-observed':'可见绘片','unresolved-paint':'有颜色，绘片归属待核对','outside-view':'画幅外'};

export function mountSourceSamples(host,{model,service,select,dispatch,notify,openLocalSkin}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>检查原画覆盖</summary><label>原画坐标 X、Y<input data-source-xy></label><button type="button">检查此点</button><output aria-live="polite"></output><button type="button" data-pick-paint disabled>选中此绘片</button>';
  host.append(panel);
  const stage=element('svg',{width:'100%',height:220,'aria-label':'点击原画检查可见绘片'});
  const art=element('image',{preserveAspectRatio:'none'}),marker=element('circle',{r:4,fill:'none',stroke:'#ed3861','vector-effect':'non-scaling-stroke'});
  stage.style.cursor='crosshair';stage.append(art,marker);panel.querySelector('label').before(stage);
  const input=panel.querySelector('input'),output=panel.querySelector('output');
  const pick=panel.querySelector('[data-pick-paint]');
  const witnesses=addPaintWitnesses(panel,stage,marker,{model,dispatch,notify,openLocalSkin});
  let current,lastRevision,target,request=0;
  pick.onclick=()=>{if(target&&model()===current&&lastRevision===current.revision)select(target);};
  function refresh(){
    const m=model();
    if(!panel.open||(current===m&&lastRevision===m.revision))return;
    current=m;lastRevision=m.revision;request++;target=null;pick.disabled=true;output.textContent='';marker.style.display='none';
    witnesses.refresh();
    const [x,y,width,height]=m.view;
    stage.setAttribute('viewBox',m.view.join(' '));art.setAttribute('href',restImage(m));
    for(const [key,value] of Object.entries({x,y,width,height}))art.setAttribute(key,value);
  }
  async function inspect(point){
    const serial=++request,doc=model(),revision=doc.revision;
    target=null;pick.disabled=true;witnesses.show(null);
    if(point.length!==2||!point.every(Number.isFinite)){output.textContent='请输入两个有限的 SVG 坐标';return;}
    marker.setAttribute('cx',point[0]);marker.setAttribute('cy',point[1]);
    marker.setAttribute('r',Math.max(...model().view.slice(2))*.012);marker.style.display='';
    output.textContent='正在读取原画…';
    try{
      const result=await service({op:'structure.sampleSource',points:[point],islands:true});
      if(serial!==request||doc!==model()||revision!==doc.revision)return;
      const row=result.samples[0],coverage=row.alpha===null?'':' · 覆盖 '+row.alpha+'/255';
      target=row.target;pick.disabled=!target;
      witnesses.show(result);
      output.textContent=labels[row.state]+coverage+(row.target?' · '+row.target:'');
    }catch(error){if(serial===request)output.textContent=error.message;}
  }
  stage.onclick=e=>{
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(stage.getScreenCTM().inverse());
    input.value=[point.x,point.y].map(n=>+n.toFixed(4)).join(', ');
    inspect([point.x,point.y]);
  };
  panel.querySelector('button').onclick=()=>inspect(input.value.trim().split(/[\s,，]+/).map(Number));
  panel.ontoggle=refresh;return refresh;
}
