import {collections} from './property-tracks.mjs';

const labels={parts:'部件',bones:'骨',parameters:'参数',slots:'插槽',constraints:'约束',orders:'绘序',attachments:'附件',physics:'惯性'};

function entries(tpl){
  const groups=new Map();
  function add(kind,id){
    if(!labels[kind]||!id)return;
    if(!groups.has(kind))groups.set(kind,new Set());
    groups.get(kind).add(id);
  }
  for(const item of [...tpl.forms??[],...tpl.outlines??[],...tpl.skins??[]])add('parts',item.target);
  for(const bone of tpl.bones??[])add('bones',bone.id);
  for(const p of Object.keys(tpl.parameters??{}))add('parameters',p);
  for(const c of tpl.clips??[]){
    for(const r of c.materials??[])add('parts',r.target);
    for(const r of c.propertyTracks??[]){
      add(collections[r.kind],r.target);
      if(r.kind==='order')for(const [,order] of r.keys)for(const id of order??[])add('parts',id);
    }
    for(const e of c.events??[])if(typeof e.payload?.point==='string')add('attachments',e.payload.point);
  }
  return [...groups].flatMap(([kind,ids])=>[...ids].map(id=>({kind,id})));
}

function targets(kind,rig,index){
  if(kind==='parts')return [...index.keys()];
  if(kind==='parameters')return Object.keys(rig.parameters);
  return (rig[kind]??[]).map(r=>r.id);
}

export function templateMapping({el,model,index,notify}){
  const box=el('[data-pairs]'),file=el('[type=file]'),text=el('textarea');
  const source=el('[name=sourceId]'),target=el('[name=targetId]'),mirror=el('[name=mirror]');
  let list=[],current;
  function refresh(){
    const item=list[+source.value];
    if(!item)return;
    let map;
    try{map=JSON.parse(text.value);}
    catch{return;}
    const {kind,id}=item,chosen=map?.[kind]?.[id],all=targets(kind,model().rig,index());
    const label=all.includes(id)?'同名 · '+id:'默认匹配或新建';
    if(chosen&&!all.includes(chosen))all.unshift(chosen);
    target.replaceChildren(new Option(label,''),...all.map(v=>new Option(v,v,false,v===chosen)));
    mirror.checked=!!map?.mirror;
  }
  function change(fn){
    try{
      const map=JSON.parse(text.value);fn(map);
      text.value=JSON.stringify(map,null,2);refresh();
    }catch(e){notify('请先修正映射 JSON。'+e.message);}
  }
  function show(tpl){
    list=entries(tpl);box.hidden=!list.length;
    source.replaceChildren(...list.map(({kind,id},i)=>new Option(labels[kind]+' · '+id,i)));
    refresh();
  }
  async function load(){
    const f=file.files[0];if(!f)throw Error('请先选择模板文件');
    if(current?.file!==f){
      box.hidden=true;
      current={file:f,parsed:f.text().then(JSON.parse)};
    }
    const tpl=await current.parsed;
    if(file.files[0]!==f)throw Error('所选模板已变更，请重新检查');
    if(box.hidden)show(tpl);
    return tpl;
  }
  target.onchange=()=>change(map=>{
    const {kind,id}=list[+source.value],selected=target.value;
    const group={...map[kind],[id]:selected};
    if(!selected)delete group[id];
    map[kind]=group;
  });
  mirror.onchange=()=>change(map=>map.mirror=mirror.checked);
  source.onchange=refresh;text.oninput=refresh;
  file.onchange=()=>load().catch(e=>notify(e.message));
  return {load,refresh};
}

export {entries as templateSources,targets as templateTargets};
