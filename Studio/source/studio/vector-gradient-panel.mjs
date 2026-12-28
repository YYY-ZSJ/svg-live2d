import {gradientAxes} from './vector-gradient.mjs';
import {gradientControls,mountGradientCanvas} from './vector-gradient-canvas.mjs';

const template='<summary>绘制线性或径向渐变</summary><label>渐变资源 ID<input data-id list="vector-gradient-ids"></label><datalist id="vector-gradient-ids"></datalist><label>渐变种类<select data-type><option value="linearGradient">线性</option><option value="radialGradient">径向</option></select></label><label>坐标单位<select data-units><option value="">继承或 SVG 默认</option><option value="objectBoundingBox">对象边界框</option><option value="userSpaceOnUse">对象局部用户坐标</option></select></label><label>当前渐变控制点<select data-control></select></label><div data-map></div><label>渐变坐标（JSON）<textarea data-coords rows="2"></textarea></label><label>渐变变换<input data-transform></label><label>渐变扩展方式<select data-spread><option value="">继承或 SVG 默认</option><option value="pad">末端延展</option><option value="reflect">往返</option><option value="repeat">重复</option></select></label><label>继承渐变 ID（可留空）<input data-href list="vector-gradient-ids"></label><div data-colors><label>首色标颜色<input data-first value="#44788a"></label><label>末色标颜色<input data-last value="#edaa69"></label></div><label>着色对象 ID<input data-target></label><button data-use>取当前对象作为着色目标</button><label>着色属性<select data-paint><option value="fill">填充</option><option value="stroke">描边</option></select></label><button data-try>在原画预览渐变</button><button data-back>返回原画</button><button data-save>保存渐变并着色</button><button data-select>选择渐变并编辑色标</button>';

function sourceStops(nodes,svg){
  for(const n of nodes){
    const stops=n.slice(2).filter(s=>s?.[0]==='stop');
    if(stops.length){
      const live=[...(svg.getElementById(n[1].id)?.children??[])].filter(s=>s.localName==='stop');
      return stops.map((s,i)=>{const paint=live[i]?getComputedStyle(live[i]):null;return {offset:s[1].offset??0,color:paint?.stopColor??s[1]['stop-color']??'black',opacity:paint?.stopOpacity??s[1]['stop-opacity']??1};});
    }
  }
  return [];
}
export function mountGradientPanel({host,model,index,svg,selected,select,dispatch,notify,preview,restore}){
  const panel=document.createElement('details');panel.innerHTML=template;host.append(panel);
  for(const label of panel.querySelectorAll('label'))label.lastElementChild.setAttribute('aria-label',label.firstChild.textContent);
  const q=k=>panel.querySelector('[data-'+k+']'),v=k=>q(k).value.trim();
  function chain(){
    const nodes=[],seen=new Set(),old=index().get(v('id'));
    if(old&&Object.hasOwn(gradientAxes,old[0])){nodes.push(old);seen.add(old[1].id);}
    let ref=v('href');
    while(ref&&!seen.has(ref)){
      const n=index().get(ref);if(!n||!Object.hasOwn(gradientAxes,n[0]))break;
      seen.add(ref);nodes.push(n);ref=(n[1].href??n[1]['xlink:href']??'').slice(1);
    }
    return nodes;
  }
  function state(){
    const related=chain(),parents=related.filter(n=>n[1].id!==v('id'));
    const inherited=Object.assign({},...parents.reverse().map(n=>n[1])),local=JSON.parse(v('coords')||'{}');
    const unit=v('units')||inherited.gradientUnits||'objectBoundingBox',stops=sourceStops(related,svg());
    const initial=!stops.length&&!v('href');q('colors').hidden=!initial;
    return {type:v('type'),coords:{...inherited,...local},local,box:unit==='objectBoundingBox'?[0,0,1,1]:model().view,
      transform:v('transform')||inherited.gradientTransform,spread:v('spread')||inherited.spreadMethod,
      stops:initial?[{offset:0,color:v('first')},{offset:1,color:v('last')}]:stops,initial};
  }
  const draw=mountGradientCanvas({host:q('map'),control:q('control'),read:state,write:c=>{q('coords').value=JSON.stringify(c);},notify});
  function options(){q('control').replaceChildren(...gradientControls[v('type')].map(([key,text])=>new Option(text,key)));}
  function load(){
    const n=index().get(v('id'));
    if(n&&Object.hasOwn(gradientAxes,n[0])){
      const [tag,a]=n;q('type').value=tag;q('units').value=a.gradientUnits??'';
      q('href').value=(a.href??a['xlink:href']??'').slice(1);q('spread').value=a.spreadMethod??'';
      q('transform').value=a.gradientTransform??'';
      q('coords').value=JSON.stringify(Object.fromEntries(gradientAxes[tag].filter(k=>a[k]!==undefined).map(k=>[k,a[k]])));
    }else{q('coords').value='{}';q('href').value='';q('transform').value='';q('units').value='';q('spread').value='';}
    options();draw();
  }
  function command(){
    const s=state(),old=index().get(v('id')),a=old?.[1]??{},keys=gradientAxes[s.type],cmd={op:'gradient.set',id:v('id'),type:s.type,coords:{...s.local}};
    for(const k of keys)if(Object.hasOwn(a,k)&&!(k in s.local))cmd.coords[k]=null;
    for(const [field,attr] of [['units','gradientUnits'],['spread','spreadMethod'],['transform','gradientTransform']])
      if(v(field)||Object.hasOwn(a,attr))cmd[field]=v(field)||null;
    if(v('href')||a.href||a['xlink:href'])cmd.href=v('href')?'#'+v('href'):null;
    if(s.initial)cmd.stops=s.stops;
    if(v('target')){cmd.target=v('target');cmd.paint=v('paint');}
    return cmd;
  }
  const act=(k,fn)=>q(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};
  act('use',()=>{q('target').value=selected()??'';});act('try',()=>preview(command()));act('back',restore);
  act('save',async()=>{await dispatch(command());draw();});
  act('select',()=>{if(!index().has(v('id')))throw Error('请先保存渐变');return select(v('id'));});
  q('id').onchange=load;q('type').onchange=()=>{q('coords').value='{}';options();draw();};
  for(const k of ['units','control','coords','transform','spread','href','first','last'])q(k).oninput=draw;
  let revision=-1;
  function refresh(){
    if(!panel.open||revision===model().revision)return;revision=model().revision;
    panel.querySelector('datalist').replaceChildren(...[...index()].filter(([,n])=>Object.hasOwn(gradientAxes,n[0])).map(([id])=>new Option(id,id)));
    if(!q('control').length)options();if(!q('coords').value)q('coords').value='{}';draw();
  }
  panel.ontoggle=refresh;return refresh;
}
