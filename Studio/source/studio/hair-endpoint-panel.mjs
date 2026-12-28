import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {continuationChoices,localContinuation,traceEnd} from './hair-endpoints.mjs';

export function mountEndpointPicker(panel,{model,dispatch,notify,onChoose}){
  const box=document.createElement('details');
  box.innerHTML='<summary>从可见端点补建续线</summary><div data-end-map></div><label>第一段端点<select data-first aria-label="第一段端点"></select></label><label>第二段端点<select data-second aria-label="第二段端点"></select></label><label>局部连接依据<input data-end-note></label><button data-end-save>保存局部续线候选</button>';
  panel.append(box);
  const first=box.querySelector('[data-first]'),second=box.querySelector('[data-second]'),map=box.querySelector('[data-end-map]');
  const selects=[first,second];let revision=-1,keys=[],active=0;
  function choose(index){
    const select=selects[active];select.value=String(index);active=1-active;showPoints();
  }
  function showPoints(){
    for(const dot of map.querySelectorAll('circle[data-end]')){
      const i=dot.dataset.end;dot.setAttribute('fill',i===first.value?'#196467':i===second.value?'#b03d30':'#ffffff');
    }
  }
  function refresh(){
    const m=model(),traces=continuationChoices(m.structure);box.hidden=traces.length<2;
    if(box.hidden||!box.open||revision===m.revision)return;
    revision=m.revision;
    keys=traces.flatMap(f=>[0,1].map(end=>({pair:[f.id,end],point:traceEnd(f,end),name:f.surfaceCandidate+' · '+f.id+(end?' 末端':' 起端')})));
    for(const select of selects){
      const prev=select.selectedOptions[0]?.text;
      select.replaceChildren(new Option('请选择端点',''),...keys.map((key,i)=>new Option(key.name,String(i))));
      const keep=[...select.options].find(opt=>opt.text===prev);if(keep)select.value=keep.value;
    }
    const [x,y,w,h]=m.view;
    const svg=element('svg',{width:'100%',height:220,viewBox:m.view.join(' '),'aria-label':'原画上的可见发丝端点'});
    svg.append(element('image',{href:restImage(m),x,y,width:w,height:h,preserveAspectRatio:'none'}));
    const unit=Math.max(w,h)/190;
    keys.forEach(({point},i)=>{
      const dot=element('circle',{cx:point[0],cy:point[1],r:unit*1.6,stroke:'#384b4d','stroke-width':unit*.55,'data-end':i});
      dot.style.cursor='pointer';dot.onclick=()=>choose(i);svg.append(dot);
    });
    map.replaceChildren(svg);showPoints();
  }
  selects.forEach((s,i)=>{s.onfocus=()=>{active=i;};s.onchange=()=>{active=1-i;showPoints();};});
  box.ontoggle=refresh;
  box.querySelector('[data-end-save]').onclick=async()=>{
    try{
      if(selects.some(s=>!s.value))throw Error('请在原画或列表各选一个可见端点');
      const cmd={op:'structure.addContinuation',ends:selects.map(s=>keys[Number(s.value)].pair),note:box.querySelector('[data-end-note]').value};
      const m=model(),id=localContinuation(m,cmd).id;
      await dispatch({...cmd,expectRevision:m.revision});onChoose(id);
    }catch(e){notify(e.message);}
  };
  return refresh;
}
