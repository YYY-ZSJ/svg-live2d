import {editPath} from './path-data.mjs';
import {planEffectiveStyle} from './vector-style.mjs';
import {planObjects} from './vector-objects.mjs';
import {planSelection} from './vector-selection.mjs';
import {editTopology} from './path-topology.mjs';
import {captureLegacyAnchors} from './rig-commands.mjs';
import {planBoolean} from './vector-boolean.mjs';
import {planStencil} from './vector-stencil.mjs';
import {planPivot} from './vector-pivot.mjs';
import {listSplice,nodePath,setValue} from './change-data.mjs';

function editStops(model,index,cmd) {
  const g=index.get(cmd.id);
  if(!g || !['radialGradient','linearGradient'].includes(g[0]))throw Error('请选择颜色渐变');
  const path=nodePath(model,cmd.id),stops=[];
  for(let i=2;i<g.length;i++)if(g[i]?.[0]==='stop')stops.push(i);
  let position=cmd.index;
  if(!Number.isInteger(position) || position<0 || position>(cmd.action==='insert'?stops.length:stops.length-1))throw Error('色标序号无效');
  const i=stops[position]??(stops.length?stops.at(-1)+1:g.length);
  if(cmd.action==='delete') {
    if(g[i][1].id) return planObjects(model,index,{op:'delete',id:g[i][1].id});
    return [listSplice(model,path,i,1)];
  }
  if(cmd.action!=='insert' && cmd.action!=='set')throw Error('色标操作无效');
  const node=cmd.action==='insert'?['stop',{}]:structuredClone(g[i]);
  if(cmd.offset!==undefined) {
    if(!Number.isFinite(cmd.offset) || cmd.offset<0 || cmd.offset>1)throw Error('色标位置应在 0 至 1 之间');
    node[1].offset=String(cmd.offset);
  }
  // Stops in existing v1 projects often have no ID. Resolve them by gradient and ordinal.
  for(const [field,name] of [['color','stop-color'],['opacity','stop-opacity']]) if(cmd[field]!==undefined) {
    const tempId=Symbol('stop'), local=new Map(index);
    local.set(tempId,node);
    const changes=planEffectiveStyle(model,local,{id:tempId,name,value:String(cmd[field])});
    for(const d of changes) {if(d.after===null)delete node[1][d.key];else node[1][d.key]=d.after;}
  }
  return cmd.action==='insert'?[listSplice(model,path,i,0,[node])]:[setValue(model,[...path,i],node)];
}

export function planVector(model,index,cmd) {
  if(cmd.op==='transform.pivot'||cmd.op==='transform.around')return planPivot(model,index,cmd);
  if(cmd.op==='stencil.set'||cmd.op==='stencil.apply')return planStencil(model,index,cmd);
  if(cmd.op==='path.boolean')return planBoolean(model,index,cmd);
  if(cmd.op.startsWith('selection.'))return planSelection(model,index,cmd);
  if(['path.split','path.deleteNode','path.open','path.close','path.break','path.join'].includes(cmd.op)){
    const node=index.get(cmd.id);if(node?.[0]!=='path')throw Error('请选择 SVG 路径 '+cmd.id);
    const before=node[1].d??'',after=editTopology(before,cmd);
    return [...captureLegacyAnchors(model,index,{op:'attr',id:cmd.id,name:'d'}),{scope:'attr',id:cmd.id,key:'d',before,after}];
  }
  if(cmd.op==='style')return planEffectiveStyle(model,index,cmd);
  if(cmd.op==='gradient-stop')return editStops(model,index,cmd);
  if(cmd.op==='point' || cmd.op==='arc') {
    const node=index.get(cmd.id);
    if(node?.[0]!=='path')throw Error('请选择 SVG 路径 '+cmd.id);
    const before=node[1].d??'';
    return [{scope:'attr',id:cmd.id,key:'d',before,after:editPath(before,cmd)}];
  }
  return planObjects(model,index,cmd);
}
