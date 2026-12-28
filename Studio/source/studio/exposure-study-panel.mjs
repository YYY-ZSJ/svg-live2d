import {checkExposureMotion,checkExposureRule,checkStudyTargets} from './exposure-studies.mjs';

export function readStudy(field){
  const text=k=>field(k).value.trim(), confirmed=['corner','source-span'].find(k=>field(k).checked);
  const r={id:text('id'),front:text('front'),back:text('back'),material:text('material'),roi:JSON.parse(text('roi')),
    evidence:text('evidence'),times:text('times')?text('times').split(/[，,]/).map(s=>s.trim()?Number(s):NaN):[]};
  if(text('poses'))r.poses=JSON.parse(text('poses'));
  if(text('resolution'))r.resolution=field('resolution').valueAsNumber;
  if(text('rest'))r.rest=JSON.parse(text('rest'));
  if(field('contour').checked){
    r.coverage='material-contour';
    if(text('outline'))r.outline=text('outline');
    if(confirmed||text('curve-mode'))r.contourMode=confirmed||text('curve-mode');
    if(field('paint-frame').checked)r.paintFrame='keep-visible';
  }else if(field('bridge').checked)r.coverage='material-bridge';
  return r;
}

export function writeStudy(field,r){
  for(const k of ['id','front','back','material','evidence','outline','resolution'])field(k).value=r[k]??'';
  field('roi').value=JSON.stringify(r.roi);field('times').value=r.times?.join(', ')??'';
  field('rest').value=r.rest?JSON.stringify(r.rest):'';
  field('poses').value=r.poses?JSON.stringify(r.poses,null,2):'';
  field('bridge').checked=r.coverage==='material-bridge';field('contour').checked=r.coverage==='material-contour';
  for(const k of ['corner','source-span'])field(k).checked=r.contourMode===k;
  field('curve-mode').value=['adaptive','unsplit'].includes(r.contourMode)?r.contourMode:'';
  field('paint-frame').checked=r.paintFrame==='keep-visible';
}

export function mountExposureStudies({field,action,model,index,dispatch,clearReport,notify}){
  const list=field('studies');
  const options=()=>[...(model().exposureStudies??[]).map(rule=>({rule,key:'study/'+rule.id})),
    ...(model().exposures??[]).map(({rule})=>({rule,key:'applied/'+rule.id}))];
  function buttons(){field('load-study').disabled=!list.value;field('forget-study').disabled=!list.value.startsWith('study/');}
  function refresh(){
    const current=list.value,rows=options();
    list.replaceChildren(...rows.map(({rule,key})=>new Option(rule.id+(key.startsWith('applied/')?' · 已应用':''),key)));
    if(rows.some(o=>o.key===current))list.value=current;
    buttons();
  }
  list.onchange=buttons;
  action('save-study',async()=>{
    const rule=readStudy(field);await dispatch({op:'exposure.saveStudy',rule});
    refresh();list.value='study/'+rule.id;buttons();notify('检查条件已存入工程');
  });
  action('load-study',()=>{
    const entry=options().find(o=>o.key===list.value);
    if(!entry)throw Error('请先选择一项检查条件');
    clearReport();writeStudy(field,entry.rule);
    try{checkExposureRule(entry.rule);checkExposureMotion(model(),entry.rule);checkStudyTargets(model(),index(),entry.rule);}
    catch(e){notify('已载入，可修改条件：'+e.message);return;}
    notify('已载入检查条件，可重新检查实际显露');
  });
  action('forget-study',()=>dispatch({op:'exposure.removeStudy',id:list.value.slice('study/'.length)}));
  return refresh;
}
