const point=input=>{
  const value=input.value.trim();
  if(!value)return null;
  const pair=value.split(/[，,\s]+/).map(Number);
  if(pair.length!==2||pair.some(n=>!Number.isFinite(n)))throw Error('坐标应填写 x, y');
  return pair;
};

export function addReviewForm({panel,kinds,selection,dispatch,notify,onSave}){
  const form=document.createElement('fieldset');
  form.innerHTML='<legend>从选区补建部件</legend><label>部件名称<input data-name></label><label>部件归属<select data-kind></select></label><label>原图转轴根点<input data-root placeholder="x, y"></label><label>原图转轴端点<input data-tip placeholder="x, y"></label><label>逻辑父部件<input data-owner></label><label>确认依据<input data-note></label><button type="button">保存选区为部件</button>';
  panel.append(form);
  const field=name=>form.querySelector('[data-'+name+']');
  for(const opt of kinds.options)field('kind').add(new Option(opt.text,opt.value));
  field('kind').value='unknown';
  form.querySelector('button').onclick=async()=>{
    try{
      const root=point(field('root')),tip=point(field('tip')),id=field('name').value.trim();
      if(Boolean(root)!==Boolean(tip))throw Error('指定转轴时请同时填写根点和端点');
      await dispatch({op:'structure.part',id,targets:selection(),kind:field('kind').value,owner:field('owner').value.trim()||null,
        note:field('note').value,...(root?{axis:{root,tip}}:{})});
      onSave('review/'+id);
    }catch(e){notify(e.message);}
  };
}
