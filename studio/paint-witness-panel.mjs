import {element} from './svg-dom.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {surfaceKinds} from './paint-witness.mjs';

export function addPaintWitnesses(panel,stage,marker,{model,dispatch,notify,openLocalSkin}){
  const region=element('path',{fill:'#14c8aa','fill-opacity':.38,'pointer-events':'none'});
  stage.insertBefore(region,marker);
  const section=document.createElement('div');panel.append(section);
  section.innerHTML='<label><input type="checkbox" checked data-show>显示点击处连通的可见像素</label><small data-support></small><label>此点材质<select data-kind></select></label><label>判断依据<input data-note></label><button data-save disabled>记录此点材质</button><label>已存原画标记<select data-marks></select></label><button data-local disabled>在此绘片编辑局部蒙皮</button><button data-remove disabled>撤回所选标记</button>';
  const q=k=>section.querySelector('[data-'+k+']');
  const names={hair:'头发',face:'脸部',skin:'身体皮肤',clothing:'衣物',accessory:'饰品',body:'身体',background:'背景'};
  q('kind').replaceChildren(...[...surfaceKinds,'background'].map(k=>new Option(names[k],k)));
  let observed=null,marks=new Map(),fingerprint;
  function selectedMark(){return marks.get(q('marks').value);}
  function updateTarget(){q('local').disabled=!selectedMark()||selectedMark().sourceFingerprint!==fingerprint;}
  q('marks').onchange=updateTarget;
  q('local').onclick=()=>{const mark=selectedMark();if(mark&&mark.sourceFingerprint===fingerprint)openLocalSkin(mark.target);};
  q('show').onchange=()=>region.style.display=q('show').checked?'':'none';
  function show(report){
    const row=report?.samples?.[0],island=report?.islands?.[row?.island];
    observed=island?report:null;q('save').disabled=!observed;
    q('support').textContent=island?'此片连通像素 '+island.supportPixels+' / 全绘片可见像素 '+island.totalVisiblePixels:'';
    if(!island){region.removeAttribute('d');return;}
    const [x,y,w,h]=report.view;
    region.setAttribute('transform','translate('+x+' '+y+') scale('+w/report.size[0]+' '+h/report.size[1]+')');
    region.setAttribute('d',island.runs.map(([y,x,r])=>'M'+x+' '+y+'h'+(r-x)+'v1H'+x+'z').join(''));
  }
  function refresh(){
    show(null);
    const m=model(),rows=m.structure?.paintWitnesses??[],fp=rows.length?sourceFingerprint(m):null;
    q('marks').replaceChildren(...rows.map(r=>new Option(r.target+' · '+names[r.kind]+' · '+r.point.map(n=>+n.toFixed(2)).join(', ')+
      (r.sourceFingerprint===fp?'':' · 原稿已改'),r.id)));
    marks=new Map(rows.map(r=>[r.id,r]));fingerprint=fp;updateTarget();q('remove').disabled=!rows.length;
  }
  q('save').onclick=async()=>{try{
    if(!observed)throw Error('请先点选原画');
    await dispatch({op:'structure.paintWitness',value:observed,kind:q('kind').value,note:q('note').value});
    refresh();
  }catch(e){notify(e.message);}};
  q('remove').onclick=async()=>{try{
    await dispatch({op:'structure.paintWitness',id:q('marks').value,kind:null});refresh();
  }catch(e){notify(e.message);}};
  return {show,refresh};
}
