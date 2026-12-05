import {around,at,invert,mul,rad} from './geometry.mjs';
import {captureLegacyAnchors} from './rig-commands.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {parseTransform} from './vector-transform.mjs';

const attribute='data-svg-live2d-pivot';
function pivotOf(attrs){
  if(attrs[attribute]===undefined)return [0,0];
  const raw=attrs[attribute].trim().split(/[\s,]+/);
  if(raw.length!==2||!raw.every(n=>n!==''&&Number.isFinite(Number(n))))throw Error('源枢轴无效，可重新设置');
  return raw.map(Number);
}
function sourceItem(model,index,id){
  const item=layoutGeometry(model,index,{ids:[id],measure:false}).entries.get(id);
  if(!item?.matrix)throw Error('找不到静止 SVG 局部变换或其受 CSS 控制 '+id);
  return item;
}
export function sourcePivot(model,index,id){
  const item=sourceItem(model,index,id),local=pivotOf(item.node[1]);
  return {local,root:at(item.matrix,local)};
}
export function planPivot(model,index,cmd){
  const item=sourceItem(model,index,cmd.id),attrs=item.node[1],space=cmd.space??'local';
  if(space!=='local'&&space!=='root')throw Error('坐标空间应为 local 或 root');
  const delta=(key,after)=>({scope:'attr',id:cmd.id,key,before:attrs[key]??null,after});
  if(cmd.op==='transform.pivot'){
    if(cmd.clear===true)return [delta(attribute,null)];
    const p=[cmd.x,cmd.y];
    if(!p.every(Number.isFinite))throw Error('枢轴需要两个有限坐标');
    const local=space==='local'?p:at(invert(item.matrix),p);
    if(!local.every(Number.isFinite))throw Error('枢轴坐标超出有效范围');
    return [delta(attribute,local.join(' '))];
  }
  const {angle=0,scaleX=1,scaleY=1,dx=0,dy=0}=cmd;
  if(![angle,scaleX,scaleY,dx,dy].every(Number.isFinite)||scaleX===0||scaleY===0)throw Error('位移、旋转和缩放需为有限数值，缩放不可为零');
  const pivot=pivotOf(attrs),p=space==='root'?at(item.matrix,pivot):pivot,c=Math.cos(rad(angle)),s=Math.sin(rad(angle));
  const edit=around(p,c*scaleX,s*scaleX,-s*scaleY,c*scaleY);edit[4]+=dx;edit[5]+=dy;
  const local=space==='local'?mul(parseTransform(attrs.transform),edit):mul(invert(item.parent),mul(edit,item.matrix));
  if(!local.every(Number.isFinite))throw Error('新的局部矩阵超出有效范围');
  return [...captureLegacyAnchors(model,index,{op:'transform',id:cmd.id}),delta('transform','matrix('+local.join(' ')+')')];
}
