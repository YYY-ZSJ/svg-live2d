import {sourceFingerprint} from './source-identity.mjs';
import {restImage} from './structure-rest-image.mjs';
import {element} from './svg-dom.mjs';

export function mountFootSkinReferences(host,{model,part,dispatch,notify}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>核对原画中相同画色的表面</summary><label>同色绘片<select data-color-source></select></label><output></output><label>画面判断依据<input data-color-note></label><button data-color-skin>确认所选参照是皮肤</button>';
  host.append(panel);
  const options=panel.querySelector('select'),note=panel.querySelector('input'),mark=element('circle',{
    fill:'none',stroke:'#b1213e','vector-effect':'non-scaling-stroke','stroke-width':2});
  const stage=element('svg',{width:'100%',height:180,'aria-label':'原画上可见的同色参照点'}),art=element('image',{preserveAspectRatio:'none'});
  stage.append(art,mark);options.closest('label').after(stage);
  const record=()=>part()?.footwearReview?.paintReviewChoices;
  const chosen=()=>record()?.candidates.find(c=>c.id===options.value);
  let last,sourceRevision;
  function draw(){
    const c=chosen();if(!c)return;
    mark.setAttribute('cx',c.point[0]);mark.setAttribute('cy',c.point[1]);mark.setAttribute('r',Math.max(...model().view.slice(2))*.023);
    panel.querySelector('output').textContent='原画绘片 '+c.source+' · ΔE76 '+c.deltaE76+' · '+c.visiblePixels+' 个可见像素。请核对此处是否为裸露皮肤。';
  }
  function refresh(){
    const m=model(),r=record();panel.hidden=!r;
    if(!r||!panel.open)return;
    const key=m.revision+'/'+part().id;
    if(key===last)return;
    const keep=options.value,available=r.candidates.filter(c=>m.structure.parts.some(p=>p.id===c.id&&p.status!=='confirmed'&&p.status!=='rejected'));
    panel.hidden=!available.length;
    options.replaceChildren(...available.map(c=>new Option(c.source,c.id)));if(available.some(c=>c.id===keep))options.value=keep;
    if(sourceRevision!==m.revision){const [x,y,width,height]=m.view;stage.setAttribute('viewBox',m.view.join(' '));
      for(const [attr,value] of Object.entries({x,y,width,height,href:restImage(m)}))art.setAttribute(attr,value);
      sourceRevision=m.revision;}
    note.value='';last=key;draw();
  }
  options.onchange=draw;panel.ontoggle=refresh;
  panel.querySelector('button').onclick=async()=>{
    try{
      const c=chosen(),r=record();if(!c||r.sourceFingerprint!==sourceFingerprint(model()))throw Error('请重新复核当前原画的鞋面');
      if(!note.value.trim())throw Error('请填写该原画位置属于皮肤的可见依据');
      await dispatch({op:'structure.confirm',id:c.id,value:{kind:'skin'},note:note.value.trim()});
      notify('已保存该参照的皮肤归属。点击「复核可见鞋面」更新脚部候选。');refresh();
    }catch(e){notify(e.message);}
  };
  return refresh;
}
