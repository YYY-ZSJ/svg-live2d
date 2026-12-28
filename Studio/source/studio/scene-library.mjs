import {runtimeModel} from './web-runtime.mjs';
import {sceneFormat,rateLabel,newFilm,shotStart,newActor} from './scene-model.mjs';
import {overlap} from './scene-sequence.mjs';
import {nextId,reorderShot,resizeShot,changeCanvas,setTransition} from './scene-edit.mjs';
import {choose,element} from './scene-input.mjs';
import {download} from './scene-delivery.mjs';

const el=id=>document.getElementById(id);
function listRow(i,name,info,active,onClick){
  const node=element('button');node.onclick=onClick;node.classList.toggle('active',active);
  node.append(element('small',String(i+1).padStart(2,'0')),element('strong',name),element('span',info));
  return node;
}
export function drawLibrary(ctx){
  const {state,film,at,run,seek,refresh}=ctx;
  const {shot,index}=at;
  el('title').textContent=film.title;
  el('resolution').textContent=film.width+' × '+film.height+'  /  '+rateLabel(film.fps)+' fps';
  el('shotCount').textContent=film.shots.length;
  el('join').hidden=index===0;
  if(index){
    const mode=el('transition'),length=el('overlap'),prev=film.shots[index-1];
    const limit=Math.min(prev.frames-1,prev.frames-overlap(prev),shot.frames-1,shot.frames-overlap(film.shots[index+1]));
    mode.value=shot.transition?.kind??'cut';
    length.max=limit;length.value=overlap(shot)||Math.min(limit,Math.max(1,Math.round(film.fps*.4)));
    el('join').querySelector('summary').textContent='与前一幕转场'+(shot.transition?' · '+length.value+' 帧':'');
    mode.onchange=()=>{
      length.disabled=mode.value==='cut';
      el('joinHint').textContent=length.disabled?'直接接到上一幕之后。':'最多交叠 '+limit+' 帧。两幕声音交叉淡变。相对直接切换，全片缩短交叠帧数。';
    };
    mode.onchange();
  }
  el('shotName').value=shot.name;el('length').value=shot.frames;
  el('shots').replaceChildren(...film.shots.map((s,i)=>listRow(i,s.name,(s.frames/film.fps).toFixed(2)+'s',
    index===i,run(()=>seek(shotStart(film,i))))));
  el('up').disabled=index===0;el('down').disabled=index===film.shots.length-1;
  el('delete').disabled=film.shots.length===1;
  if(!film.models.some(m=>m.id===state.model))state.model=film.models[0]?.id;
  el('models').replaceChildren(...film.models.map(({id,model},i)=>
    listRow(i,model.title,'r'+model.revision,id===state.model,run(()=>{state.model=id;refresh();}))));
  for(const k of ['replace','saveModel','insert'])el(k).disabled=!state.model;
  const uses=film.shots.map(s=>s.actors.filter(a=>a.model===state.model).length).filter(Boolean);
  el('references').textContent='当前模型用于 '+uses.length+' 幕，共 '+uses.reduce((s,v)=>s+v,0)+' 个实例。更新绑定会替换全部引用。';
}

export function setupLibrary(get,load,run){
  const click=(id,fn)=>{el(id).onclick=run(()=>fn(get()));};
  const json=async()=>{
    const file=await choose('.json');
    return file?JSON.parse((await file.text()).replace(/^\uFEFF/,'')):null;
  };
  click('open',async()=>{
    const data=await json();if(data)load(data.format===sceneFormat?data:newFilm(data));
  });
  click('settings',({film})=>{
    el('filmTitle').value=film.title;
    for(const k of ['width','height'])el(k).value=film[k];
    el('fps').value=rateLabel(film.fps);
    el('project').showModal();
  });
  click('applySettings',({edit})=>{
    const title=el('filmTitle').value.trim();
    if(!title)throw Error('请填写片名');
    edit(f=>{
      f.title=title;
      changeCanvas(f,el('width').valueAsNumber,el('height').valueAsNumber,el('fps').value);
    },'已更新影片设置');el('project').close();
  });
  el('shotName').onchange=run(()=>get().edit((f,s)=>{s.name=el('shotName').value.trim();},'已更新幕名'));
  el('length').onchange=run(()=>{
    const {edit,at}=get();edit(f=>resizeShot(f,at.index,el('length').valueAsNumber),'已更新本幕时长');
  });
  click('joinApply',({edit,state,at})=>edit(f=>{
    setTransition(f,at.index,el('transition').value,el('overlap').valueAsNumber);
    state.focus=at.index;state.frame=shotStart(f,at.index);
  },'已更新幕间转场'));
  click('newShot',({state,edit,at})=>edit(f=>{
    const index=reorderShot(f,at.index,'insert');
    state.frame=shotStart(f,index);state.focus=index;state.actor=0;
  },'已插入空白幕'));
  for(const action of ['up','down','copy','delete'])click(action,({state,edit,at})=>edit(f=>{
    const index=reorderShot(f,at.index,action);
    state.focus=index;state.frame=shotStart(f,index)+Math.min(at.local,f.shots[index].frames-1);
  },'已更新分场顺序'));
  click('insert',({edit,state})=>edit((f,s)=>{
    s.actors.push(newActor(f,s,state.model));state.actor=s.actors.length-1;state.tab='actor';
  },'角色已加入本幕'));
  click('saveModel',({film,state})=>{
    const {model}=film.models.find(m=>m.id===state.model);
    download('model.svgrig.json',{...model,history:{cursor:0,entries:[]}});
  });
  for(const id of ['replace','addModel'])click(id,async({state,edit})=>{
    const data=await json();if(!data)return;
    const model=runtimeModel(data);
    edit(f=>{
      if(id==='replace'){
        const i=f.models.findIndex(m=>m.id===state.model);f.models[i]={id:state.model,model};
      }else{state.model=nextId(f.models,'m');f.models.push({id:state.model,model});}
    },id==='replace'?'已同步全部引用，可以撤销':'模型已加入共享库');
  });
}
