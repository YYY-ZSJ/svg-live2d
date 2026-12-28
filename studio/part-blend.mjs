export const colorModes={
  normal:'正常',multiply:'正片叠底',screen:'滤色',overlay:'叠加',darken:'变暗',lighten:'变亮',
  'color-burn':'颜色加深','color-dodge':'颜色减淡','soft-light':'柔光','hard-light':'强光',
  add:'相加','add-glow':'相加发光','linear-burn':'线性加深','linear-light':'线性光',hue:'色相',color:'颜色',difference:'差值',
  exclusion:'排除',saturation:'饱和度',luminosity:'明度'
};
export const alphaModes={over:'正常叠放',atop:'保持底图透明度',out:'擦除底图',conjoint:'取较大覆盖率',disjoint:'覆盖率相加'};
const arithmetic=new Set(['add','add-glow','linear-burn','linear-light']);
export const needsFilter=rule=>(rule.alphaMode??'over')!=='over'||arithmetic.has(rule.mode);
export function opacityOf(rule,pose){
  const factor=rule.parameter?Math.max(0,Math.min(1,pose[rule.parameter])):1;
  return (rule.alpha??1)*factor;
}
export function checkComposite(rule,rig){
  return Object.hasOwn(colorModes,rule.mode??'normal')&&Object.hasOwn(alphaModes,rule.alphaMode??'over')&&
    Number.isFinite(rule.alpha??1)&&(rule.alpha??1)>=0&&(rule.alpha??1)<=1&&
    (rule.parameter===undefined||Object.hasOwn(rig.parameters,rule.parameter));
}
