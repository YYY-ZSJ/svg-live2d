import {switchPlan,switchTracks,switchChannels} from './part-switch.mjs';
import {sampleTrack} from './value-curve.mjs';
import {timelineOwner} from './motion-owner.mjs';

function createPanel(host){
  const box=document.createElement('fieldset');
  box.dataset.modelTool='partSwitch';box.dataset.keywords='手势 手型 换手 淡变 换件 联动';
  box.className='rig-controls part-switch';
  box.innerHTML=`<legend>部件切换与联动</legend>
    <label>切换组 ID<input name="id"></label>
    <label>过渡秒数<input name="fade" type="number" min="0" step="any"></label>
    <small>每项填透明度参数和 SVG 对象。缺少的参数会自动建立。首项初始显示，跟随件共享切换时刻。</small>
    <div data-members></div>
    <button data-add>加选项</button><button data-setup>保存组与绑定</button>
    <label>写入位置<select name="clip"></select></label>
    <div data-events></div>
    <button data-mark>加切换时刻</button><button data-now>取播放头</button>
    <label>预览秒数<input name="time" type="number" min="0" step="any"></label>
    <button data-preview>预览该时刻</button><button data-back>恢复画面</button>
    <label><input type="checkbox" name="replace"> 覆盖本组已有参数键</label>
    <button data-write>写入切换键</button><output aria-live="polite"></output>`;
  host.append(box);
  return box;
}

function editorRows(members,marks,model,selected,message){
  function choices(){
    for(const select of marks.querySelectorAll('select')){
      const old=select.value;
      select.replaceChildren(...[...members.children].map((m,i)=>new Option(m.querySelector('[data-param]').value||'选项 '+(i+1),String(i))));
      if(old!==''&&+old<select.length)select.value=old;
    }
  }
  function part(row,name='',target='',linked=false){
    const line=document.createElement('div');line.className='part-switch-line';
    const text=linked?'跟随':'主件';
    line.innerHTML=`<input data-param aria-label="${text}参数" placeholder="${text}参数">
      <input data-target aria-label="${text}对象" placeholder="对象 ID">
      <button title="采用当前图层">取层</button><button aria-label="移除此${text}">×</button>`;
    const [parameter,object]=line.querySelectorAll('input'),[pick,remove]=line.querySelectorAll('button');
    parameter.value=name;object.value=target;parameter.oninput=choices;
    pick.onclick=()=>{object.value=selected()??'';};
    remove.onclick=()=>{
      if(linked)line.remove();
      else{row.remove();marks.replaceChildren();message('选项顺序改变，请重新填写切换时刻');}
    };
    row.querySelector('button[data-link]').before(line);
  }
  function addMember(member){
    const row=document.createElement('div');
    row.innerHTML='<button data-link>加跟随件</button>';
    row.firstElementChild.onclick=()=>part(row,'','',true);
    members.append(row);
    if(member)switchChannels(member).forEach((name,j)=>{
      const target=model().rig.composites?.find(c=>c.parameter===name)?.target;
      part(row,name,target,!!j);
    });
    else part(row);
    choices();
  }
  function mark(time){
    const row=document.createElement('div');row.className='part-switch-time';
    row.innerHTML='<input type="number" step="any" min="0" aria-label="切换秒数"><select aria-label="显示选项"></select><button aria-label="删时刻">×</button>';
    row.firstElementChild.value=time;
    row.lastElementChild.onclick=()=>row.remove();
    marks.append(row);choices();
    row.querySelector('select').selectedIndex=Math.min(marks.children.length,members.children.length)-1;
  }
  return {addMember,mark};
}

export function mountPartSwitch(host,{model,selected,dispatch,notify,preview,restore,onSave,exportPose}){
  const box=createPanel(host),get=selector=>box.querySelector(selector);
  const input=name=>get('[name="'+name+'"]'),members=get('[data-members]'),marks=get('[data-events]');
  const message=text=>get('output').textContent=text;
  let active,stamp,trial,sourceIds;
  const {addMember,mark}=editorRows(members,marks,model,selected,message);
  function build(){
    const targets=Object.create(null);
    const list=[...members.children].map(m=>{
      const [parameter,...links]=[...m.querySelectorAll('.part-switch-line')].map(line=>{
        const name=line.querySelector('[data-param]').value.trim();
        targets[name]=line.querySelector('[data-target]').value.trim();
        return name;
      });
      return {parameter,links};
    });
    const group={id:input('id').value.trim(),fade:input('fade').valueAsNumber,members:list};
    if(sourceIds)group.sourceIds=Object.fromEntries(Object.keys(targets).filter(k=>Object.hasOwn(sourceIds,k)).map(k=>[k,sourceIds[k]]));
    const events=[...marks.children].map(row=>{
      const index=row.querySelector('select').selectedIndex;
      return [row.firstElementChild.valueAsNumber,list[index]?.parameter];
    }).sort((a,b)=>a[0]-b[0]);
    return {group,events,targets,clip:input('clip').value};
  }
  const bind=(key,fn)=>get('[data-'+key+']').onclick=async()=>{
    try{await fn();}catch(e){message(e.message);notify(e.message);}
  };
  async function save(keys){
    const {group,targets,events,clip}=build();
    const command=switchPlan(model(),group,{targets,events:keys?events:undefined,clip,replace:input('replace').checked});
    const pending=keys?[]:[...marks.children].map(r=>[r.firstElementChild.value,r.querySelector('select').selectedIndex]);
    await dispatch(command);onSave(group.id);
    input('clip').value=clip;
    for(const [time,i] of pending){mark(time);marks.lastElementChild.querySelector('select').selectedIndex=i;}
    message(keys?'已写入 '+events.length+' 个切换时刻，可逐键调整':'已保存组与绑定，时间线未改动');
  }
  bind('add',()=>addMember());
  bind('mark',()=>mark(marks.children.length?'':0));
  bind('now',()=>mark(exportPose().time));
  bind('back',restore);
  bind('preview',()=>{
    const {group,targets,events,clip}=build(),t=input('time').valueAsNumber;
    const {owner}=timelineOwner(model(),clip);
    if(!(t>=0&&t<=owner.duration))throw Error('预览时刻超出范围');
    const tracks=switchTracks(group,events,owner.duration),plan=switchPlan(model(),group,{targets});
    const values=Object.fromEntries(Object.entries(tracks).map(([name,k])=>[name,sampleTrack(k,t)]));
    plan.commands.push({op:'pose',values});trial=preview(plan);
    message('试摆本组 · '+group.members.map(({parameter:p})=>p+' '+Math.round(values[p]*100)+'%').join(' / '));
  });
  bind('setup',()=>save(false));bind('write',()=>save(true));
  return (kind,item,initial)=>{
    box.hidden=kind!=='partSwitch';
    if(box.hidden){active=null;trial?.cancel();trial=null;return;}
    const m=model(),group=item??initial,key=m.revision+'/'+group.id;
    if(active===m&&stamp===key)return;
    active=m;stamp=key;sourceIds=group.sourceIds;
    input('id').value=group.id;input('id').readOnly=!!item;
    input('fade').value=group.fade;input('replace').checked=false;
    input('clip').replaceChildren(new Option('主时间轴',''),...(m.animation.clips??[]).map(c=>new Option(c.label??c.id,c.id)));
    members.replaceChildren();marks.replaceChildren();
    group.members.forEach(addMember);
    input('time').value=exportPose().time;
    message('保存组只建立切换关系。写入前可预览本组透明度。');
  };
}
