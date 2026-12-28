import {affineDefaults,inheritanceModes,keepsLength} from './skeleton-transform.mjs';

const titles={scaleX:'骨骼横向缩放',scaleY:'骨骼纵向缩放',shear:'骨骼剪切角（°）'};
const modes={normal:'完整父变换',translation:'仅跟随关节位置',orthogonal:'继承旋转与镜像',rotation:'仅继承旋转',stretch:'仅继承拉伸与剪切',
  direction:'沿父骨变形方向定长（随镜像）',directionUpright:'沿父骨变形方向定长（不翻面）',worldStretch:'沿父骨轴拉伸（不随旋转）'};

export function mountBoneAxes(host,{current,dispatch,notify}) {
  const group=document.createElement('fieldset'),legend=document.createElement('legend'),inputs={};
  group.dataset.modelTool='skeleton';
  legend.textContent='骨骼局部变换';group.append(legend);host.append(group);
  for(const [key,title] of Object.entries(titles)){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='number';input.step='any';input.style.width='5em';label.append(title,input);group.append(label);inputs[key]=input;
  }
  const label=document.createElement('label'),mode=document.createElement('select'),save=document.createElement('button');
  for(const value of inheritanceModes)mode.add(new Option(modes[value],value));
  label.append('父变换继承方式',mode);save.textContent='应用骨骼局部变换';group.append(label,save);
  const offset=document.createElement('input'),row=document.createElement('label');
  offset.type='number';offset.step='any';row.append('定长方向偏角（°）',offset);group.insertBefore(row,save);
  mode.onchange=()=>{row.hidden=!keepsLength(mode.value);};
  save.onclick=async()=>{
    try{
      const bone=current(),value={...bone,inherit:mode.value};
      for(const [key,input] of Object.entries(inputs)){
        if(!Number.isFinite(input.valueAsNumber))throw Error('请输入有效数值 '+titles[key]);
        value[key]=input.valueAsNumber;
      }
      if(keepsLength(value.inherit)&&offset.value!=='')value.directionOffset=offset.valueAsNumber;
      else delete value.directionOffset;
      await dispatch({op:'skeleton.set',value});
    }catch(e){notify(e.message);}
  };
  return bone=>{
    group.hidden=!bone;if(!bone)return;
    for(const [key,input] of Object.entries(inputs))input.value=bone[key]??affineDefaults[key];
    mode.value=bone.inherit??'normal';offset.value=bone.directionOffset??0;mode.onchange();
  };
}
