import {jointLabel} from './limb-joint-panel.mjs';
import {currentJointReviews} from './limb-joint-review.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const point=input=>{
  const value=input.value.trim();
  if(!value)return null;
  const pair=value.split(/[，,\s]+/).map(Number);
  if(pair.length!==2||pair.some(n=>!Number.isFinite(n)))throw Error('坐标应填写 x, y');
  return pair;
};

export function addReviewForm({panel,model,kinds,selection,dispatch,notify,onSave}){
  const form=document.createElement('fieldset');
  form.innerHTML='<legend>从选区补建部件</legend><label>部件名称<input data-name></label><label>部件归属<select data-kind></select></label><label>原图转轴根点<input data-root placeholder="x, y"></label><label>原图转轴端点<input data-tip placeholder="x, y"></label><label>逻辑父部件<input data-owner></label><label>确认依据<input data-note></label><button type="button">保存选区为部件</button>';
  panel.append(form);
  const field=name=>form.querySelector('[data-'+name+']');
  const root=field('root'),jointField=document.createElement('label'),joint=document.createElement('select');
  joint.setAttribute('aria-label','转轴根点来源');jointField.append('转轴根点来源',joint);root.closest('label').before(jointField);
  let current=[],lastModel,lastRevision;
  function syncRoot(){
    const mark=current.find(row=>row.name===joint.value);
    if(mark)root.value=mark.xy.join(', ');
    else if(root.readOnly)root.value='';
    root.readOnly=Boolean(mark);
  }
  function refreshJoints(){
    const m=model(),previous=joint.value;
    if(m===lastModel&&m.revision===lastRevision)return;
    lastModel=m;lastRevision=m.revision;
    current=m.structure?.limbJointReview?.length?currentJointReviews(m,sourceFingerprint(m)):[];
    joint.replaceChildren(new Option('手填原图坐标',''),...current.map(row=>new Option(jointLabel(row.name),row.name)));
    if(current.some(row=>row.name===previous))joint.value=previous;
    syncRoot();
  }
  joint.onchange=syncRoot;
  for(const opt of kinds.options)field('kind').add(new Option(opt.text,opt.value));
  field('kind').value='unknown';
  form.querySelector('button').onclick=async()=>{
    try{
      const xy=point(root),tip=point(field('tip')),id=field('name').value.trim();
      if(Boolean(xy)!==Boolean(tip))throw Error('指定转轴时请同时填写根点和端点');
      await dispatch({op:'structure.part',id,targets:selection(),kind:field('kind').value,owner:field('owner').value.trim()||null,
        note:field('note').value,...(xy?{axis:{root:xy,tip,...(joint.value?{rootJoint:joint.value}:{})}}:{})});
      onSave('review/'+id);
    }catch(e){notify(e.message);}
  };
  return refreshJoints;
}
