import {listSplice,nodePath,setValue} from './change-data.mjs';
import {exposureBounds} from './exposure-grid.mjs';

export function checkExposureRule(r){
  for(const k of ['id','front','back','material','evidence'])if(typeof r?.[k]!=='string'||!r[k].trim())throw Error('接触检查缺少 '+k);
  if(!/^[\p{L}_][\p{L}\p{N}_.:-]*$/u.test(r.id))throw Error('接触 ID 无效');
  if(!Array.isArray(r.times)||!r.times.length||r.times.some(t=>!Number.isFinite(t)||t<0))throw Error('请提供时间轴内需要检查的秒数');
  if(r.coverage!=null&&!['material-bridge','material-contour'].includes(r.coverage))throw Error('显露材质检查方式无效');
  if(r.contourMode!=null&&(r.coverage!=='material-contour'||!['adaptive','unsplit','corner','source-span'].includes(r.contourMode)))throw Error('衣纹轮廓模式无效');
  if(r.contourMode==='corner'&&r.outline)throw Error('折角的独立描边需要单独确认');
  if(r.contourMode==='source-span'&&r.outline)throw Error('恢复完整曲段时，独立描边需要另外确认');
  if(r.paintFrame!=null&&(r.coverage!=='material-contour'||r.paintFrame!=='keep-visible'))throw Error('材质参考方式无效');
  if(r.outline!=null&&(r.coverage!=='material-contour'||typeof r.outline!=='string'||!r.outline.trim()||r.outline===r.material))throw Error('共同描边需要独立的已确认源对象');
  if(r.rest!=null&&(typeof r.rest!=='object'||Array.isArray(r.rest)||!Object.values(r.rest).every(Number.isFinite)))throw Error('参考姿态需要参数名与有限数值');
  exposureBounds(r);
}
export function checkExposureMotion(model,r){
  if(r.times.some(t=>t>model.animation.duration))throw Error('采样秒数超出当前动画长度，请修正接触检查条件');
  for(const [id,value] of Object.entries(r.rest??{})){
    const p=model.rig.parameters[id];
    if(!Object.hasOwn(model.rig.parameters,id)||value<p.min||value>p.max)throw Error('接触参考姿态的参数不存在或超出范围 '+id);
  }
}
export function checkStudyTargets(model,index,r){
  for(const id of [r.front,r.back,r.material,...(r.outline?[r.outline]:[])])if(!index.has(id))throw Error('接触对象不存在 '+id);
  if(index.get(r.back)[0]!=='g'||index.get(r.material)[0]!=='path'||(r.outline&&index.get(r.outline)[0]!=='path'))throw Error('请指定后件组、填色路径和有效描边');
  const front=nodePath(model,r.front),back=nodePath(model,r.back),material=nodePath(model,r.material),under=(path,parent)=>parent.every((v,i)=>v===path[i]);
  if(!under(material,back)||under(front,back)||under(back,front)||r.outline&&under(nodePath(model,r.outline),front))throw Error('请检查前后件是否独立，以及填色或描边的归属');
}
export function validateExposureStudies(model){
  const rows=model.exposureStudies;
  if(rows===undefined)return;
  if(!Array.isArray(rows))throw Error('已保存的接触检查条件应为列表');
  const ids=new Set();
  for(const rule of rows){
    checkExposureRule(rule);
    if(ids.has(rule.id))throw Error('已保存的接触 ID 重复 '+rule.id);
    ids.add(rule.id);
  }
}
export function planExposureStudy(model,index,cmd){
  const save=cmd.op==='exposure.saveStudy';
  if(!save&&cmd.op!=='exposure.removeStudy')return null;
  const rows=model.exposureStudies??[],path=['exposureStudies'];
  const i=rows.findIndex(r=>r.id===(save?cmd.rule?.id:cmd.id));
  if(!save){
    if(i<0)throw Error('找不到已保存的接触检查条件');
    return [listSplice(model,path,i,1)];
  }
  const r=cmd.rule;
  checkExposureRule(r);checkExposureMotion(model,r);checkStudyTargets(model,index,r);
  if(i>=0)return [setValue(model,[...path,i],r)];
  return [model.exposureStudies?listSplice(model,path,rows.length,0,[r]):setValue(model,path,[r])];
}
