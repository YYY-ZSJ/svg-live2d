import {setValue} from './change-data.mjs';
export function validateView(view) {
  if(!Array.isArray(view)||view.length!==4||!view.every(Number.isFinite)||view[2]<=0||view[3]<=0)throw Error('画幅需为 [x, y, 正宽, 正高]');
  return view;
}
export function blankProject(title,width,height) {
  const view=validateView([0,0,width,height]);
  if(typeof title!=='string'||!title.trim())throw Error('请输入工程名');
  return {format:'svg-live2d.studio',version:2,title,view,source:{name:'drawing.svg',sha256:null,svg:['svg',{xmlns:'http://www.w3.org/2000/svg',id:'drawing',viewBox:view.join(' ')}]},
    rig:{parameters:{},bone:null,surfaces:[],eyes:[],strands:[],occlusion:[],physics:[]},pose:{},
    animation:{duration:4,tracks:{}},history:{cursor:0,entries:[]},revision:0,provenance:{source:'created-in-studio'}};
}
export function planSettings(model,index,cmd){
  if(cmd.op!=='project.set')return null;
  const out=[];
  if(cmd.title!==undefined){
    if(typeof cmd.title!=='string'||!cmd.title.trim())throw Error('请输入工程名');
    out.push(setValue(model,['title'],cmd.title));
  }
  if(cmd.view!==undefined)out.push(setValue(model,['view'],validateView(cmd.view)));
  if(!out.length)throw Error('需要工程名称或画幅');return out;
}
