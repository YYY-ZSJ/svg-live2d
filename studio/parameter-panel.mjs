import {bookmarkPose} from './parameter-library.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {planParameterRename} from './parameter-rename.mjs';
import {templateCommands} from './parameter-templates.mjs';

function parseRename(text){
  const entries=new Map();
  for(const line of text.split(/\r?\n/)){
    if(!line.trim())continue;
    const [a,b,...extra]=line.split('=').map(s=>s.trim());
    if(!a||!b||extra.length)throw Error('改名每行填写 原ID = 新ID');
    if(entries.has(a))throw Error('重复的源 ID '+a);
    entries.set(a,b);
  }
  return Object.fromEntries(entries);
}

export function mountParameterPanel({host,model,dispatch,preview,restore,notify,observe,pause}){
  const section=document.createElement('details');
  section.innerHTML=`<summary>参数模板、分组、书签与批量改名</summary>
  <label>模板<select data-template><option value="avatar">Studio 头像与口型</option><option value="action">游戏动作</option><option value="standard">标准 ID · 头像</option></select></label>
  <div class="commands"><button data-inspect>检查模板</button><button data-create>只补缺项</button></div>
  <label>分组<select data-group></select></label>
  <label>分组 ID<input data-group-id></label><label>分组名称<input data-group-name></label>
  <label>成员 · Ctrl / Shift 多选<select data-members multiple size="6"></select></label>
  <div class="commands"><button data-group-save>保存分组</button><button data-group-drop>删除分组</button></div>
  <label>姿态书签<select data-mark></select></label>
  <label>书签 ID<input data-mark-id></label><label>书签名称<input data-mark-name></label>
  <small>选取成员后保存当前画面，未选时记录所有手动参数。驱动结果随输入重算。</small>
  <div class="commands"><button data-mark-save>保存当前姿态</button><button data-mark-apply>应用书签</button><button data-mark-drop>删除书签</button></div>
  <label>批量改名 · 支持交换 ID<textarea data-map rows="4" placeholder="yaw = 头部左右&#10;blink = 眨眼"></textarea></label>
  <div class="commands"><button data-check>检查引用</button><button data-preview>预览改名</button>
    <button data-restore>返回原稿</button><button data-rename>应用改名</button></div>
  <pre data-report style="max-height:15em;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere"></pre>`;
  host.append(section);
  const el=k=>section.querySelector('[data-'+k+']'),val=k=>el(k).value.trim(),log=t=>{el('report').textContent=t;};
  const run=fn=>async()=>{try{await fn();}catch(e){log(e.message);notify(e.message);}};
  const members=()=>Array.from(el('members').selectedOptions,o=>o.value);
  function pick(kind){
    const list=kind==='group'?model().rig.parameterGroups:model().rig.parameterBookmarks;
    const r=list?.find(row=>row.id===val(kind));
    el(kind+'-id').value=r?.id??'';el(kind+'-name').value=r?.label??'';
    if(kind==='group')for(const item of el('members').options)item.selected=!!r?.members.includes(item.value);
  }
  function refresh(){
    const {parameters,parameterGroups,parameterBookmarks}=model().rig;
    el('members').replaceChildren(...Object.entries(parameters).map(([id,p])=>new Option((p.label??id)+' · '+id,id)));
    for(const [key,list] of [['group',parameterGroups],['mark',parameterBookmarks]]){
      const id=val(key);
      el(key).replaceChildren(new Option('新建',''),...(list??[]).map(r=>new Option(r.label+' · '+r.id,r.id)));
      if(list?.some(r=>r.id===id))el(key).value=id;
      pick(key);
    }
  }
  async function template(apply){
    const {command,created,skipped}=templateCommands(model(),val('template'));
    if(apply&&command.commands.length)await dispatch(command);
    log((apply?'新增':'待新增')+' '+created.length+' 个参数  '+created.join('、')+'\n保留已有 '+skipped.length+' 个参数  '+skipped.join('、'));
  }
  el('inspect').onclick=run(()=>template(false));el('create').onclick=run(()=>template(true));
  for(const key of ['group','mark']){
    const op=key==='group'?'param.group':'param.bookmark';
    el(key).onchange=()=>pick(key);
    el(key+'-drop').onclick=run(()=>dispatch({op,id:val(key),remove:true}));
    el(key+'-save').onclick=run(async()=>{
      const id=val(key+'-id'),label=val(key+'-name')||id,cmd={op,id,label};
      if(key==='group')cmd.members=members();
      else{
        pause();
        const r=model().rig,derived=new Set([...(r.parameterDrivers??[]).map(d=>d.target),
          ...pendulumOutputIds(r.pendulums)]);
        const selected=members(),ids=selected.length?selected:Object.keys(r.parameters);
        const pose=observe().pose;
        cmd.values=Object.fromEntries(ids.filter(n=>!derived.has(n)).map(n=>[n,pose[n]]));
        if(!Object.keys(cmd.values).length)throw Error('请选取至少一个手动参数');
      }
      await dispatch(cmd);el(key).value=id;pick(key);log('已保存 '+label);
    });
  }
  el('mark-apply').onclick=run(()=>dispatch(bookmarkPose(model(),val('mark'))));
  function rename(){
    const map=parseRename(val('map')),{references}=planParameterRename(model(),map);
    log('将更新 '+references.length+' 处定义与引用\n'+references.map(r=>r.from+' → '+r.to+'  '+r.path).join('\n'));
    return {op:'param.rename',map};
  }
  el('check').onclick=run(rename);el('preview').onclick=run(()=>preview(rename()));el('restore').onclick=run(restore);
  el('rename').onclick=run(async()=>{await dispatch(rename());el('map').value='';log('已完成整批改名，可撤销。');});
  refresh();return refresh;
}
