import {relatedBindings} from './structure-inspection.mjs';
import {copyId} from './vector-references.mjs';

const bindingLabels={form:'关键形',curve:'曲线',strand:'发束锚点',meshLink:'共用网格',physics:'物理',
  deformer:'变形器',surface:'投影表面',order:'绘序',eye:'眼睑',gaze:'视线',occlusion:'遮挡',crossing:'局部绘序',
  slot:'插槽',attachment:'裁剪附件',path:'导向路径',ink:'伴随线稿',material:'材质轨道',bone:'头部骨骼'};

// Adjacent siblings already inherit their ancestors. A moving mesh must stay
// on one master so future edits to its weights and deformer reach both paths.
function contourBinding(model,target,newId){
  if(model.rig.outlines?.some(o=>o.target===target))
    return {reason:'原轮廓已按段绑定，请先在副本确认重绑方案再拆片'};
  const patch=model.exposures?.find(p=>p.objects.includes(target)||p.contour&&[p.rule.material,p.rule.outline].includes(target));
  if(patch)return {reason:'此轮廓仍由补片 '+patch.id+' 管理，请先移除该补片，分离后重新检查暴露范围'};
  const bindings=relatedBindings(model,new Set([target])).filter(b=>b.targets.length);
  const {skins=[],meshLinks=[]}=model.rig,skin=skins.find(s=>s.target===target);
  const share=skin?.mesh&&!skin.regionBinding&&(!!skin.vertexWeights||bindings.some(b=>b.type==='deformer'));
  const blocked=bindings.filter(b=>b.type!=='skin'&&!(share&&b.type==='deformer'))
    .map(b=>[bindingLabels[b.type]??b.type,b.id].filter(Boolean).join(' '));
  if(skin?.mesh&&!share)blocked.push('网格蒙皮 '+skin.id);
  if(blocked.length)return {reason:'无法自动迁移'+blocked.join('、')+'，请先改用父组控制，或解除相关绑定后分离并重新绑定'};
  if(!skin)return {};
  if(share){
    const id=copyId(new Set([newId,...meshLinks.map(l=>l.id)]),skin.id);
    return {link:{id,target:newId,source:skin.id,...(skin.render?{render:skin.render}:{})}};
  }
  const id=copyId(new Set([newId,...skins.map(s=>s.id)]),skin.id);
  return {skin:{id,target:newId,weights:{...skin.weights}}};
}

export function contourEdit(model,target,newId,selected,remaining){
  if(!remaining)return {reason:'原稿只有一条子路径'};
  const {skin,link,reason}=contourBinding(model,target,newId);
  if(reason)return {reason};
  const commands=[
    {op:'duplicate',id:target,newId},{op:'attr',id:target,name:'d',value:remaining},
    {op:'attr',id:newId,name:'d',value:selected}];
  if(skin)commands.push({op:'skin.set',value:skin});
  if(link)commands.push({op:'meshLink.set',value:link});
  return {commands,skin,link};
}
