export function showChannelMix(host,clip,name,dispatch,notify){
  const rule=clip?.mix?.channels[name];
  host.replaceChildren();
  if(!rule||!clip.tracks[name])return;
  const form=document.createElement('fieldset');
  form.innerHTML='<legend></legend><label>曲线混合<select aria-label="曲线混合方式">'+
    '<option value="override">覆盖</option><option value="add">加法</option><option value="multiply">乘法</option></select></label>'+
    '<div class="coord"><label>独立淡入 s<input type="number" min="0" step="any" placeholder="继承"></label>'+
    '<label>独立淡出 s<input type="number" min="0" step="any" placeholder="继承"></label></div>'+
    '<button type="button">保存曲线混合</button>';
  const type=form.querySelector('select'),[fadeIn,fadeOut]=form.querySelectorAll('input');
  form.querySelector('legend').textContent='来源 · '+rule.id;
  type.value=rule.mode;
  fadeIn.value=rule.fadeIn??'';fadeOut.value=rule.fadeOut??'';
  async function save(swap){
    try{
      const mix=structuredClone(clip.mix),current=mix.channels[name];
      current.mode=type.value;
      for(const [key,input] of Object.entries({fadeIn,fadeOut})){
        if(input.value==='')delete current[key];else current[key]=input.valueAsNumber;
      }
      const cmd={op:'motion-clip',id:clip.id,mix};
      if(swap){
        const {partner,effect,...prior}=current,{keys,...other}=partner;
        mix.channels[name]={...other,...(effect?{effect}:{}),partner:{...prior,keys:clip.tracks[name]}};
        cmd.tracks={...clip.tracks,[name]:keys};
      }
      await dispatch(cmd);
    }catch(error){notify(error.message);}
  }
  form.querySelector('button').onclick=()=>save(false);
  if(rule.partner){
    const next=document.createElement('button');next.type='button';next.textContent='切换编辑 '+rule.partner.id;
    next.onclick=()=>save(true);form.append(next);
  }
  host.append(form);
}
