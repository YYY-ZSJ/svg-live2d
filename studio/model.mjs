import {applyDataChange} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {planVector} from './vector-commands.mjs';
import {planRig,captureLegacyAnchors} from './rig-commands.mjs';
import {validateBindings} from './rig-check.mjs';
import {planMotion,validateMotion} from './motion-commands.mjs';
import {validateModeling} from './modeling-check.mjs';
import {planModeling} from './modeling-commands.mjs';
import {transferKey} from './keyform-transfer.mjs';
import {bindContinuation,detachContinuation} from './hair-continuation.mjs';
import {planStructure,bindingProposal,checkStructure} from './structure-commands.mjs';
import {checkInkBindings,planInkBindings} from './ink-companions.mjs';
import {planContactBinding} from './contact-binding.mjs';
import {bindSourceStroke} from './source-stroke-record.mjs';
import {limbContact} from './limb-binding.mjs';
import {bindFootRegions} from './footwear-region-binding.mjs';
import {bindFootStack} from './footwear-stack.mjs';
import {attachFootStack} from './footwear-contact.mjs';
import {planInterop} from './interop-data.mjs';
import {planResources,validateResources} from './resource-commands.mjs';
import {planViewKey,validateViewShapes} from './view-shape.mjs';
import {planViewCorrection,validateViewCorrections} from './view-commands.mjs';
import {planExposure,validateExposure} from './exposure-commands.mjs';
import {planSettings,validateView} from './project-settings.mjs';
import {planDriver,validateDrivers} from './parameter-drivers.mjs';
export {pointsOf} from './path-data.mjs';
export {sampleMotion as sample} from './motion-runtime.mjs';
// The SVG tree is authoritative. Runtime matrices, clipping windows and playback clocks are derived.
export function walk(tree, fn) {
  if (typeof tree === 'string') return;
  fn(tree);
  for (const child of tree.slice(2)) walk(child, fn);
}
export function indexTree(tree) {
  const index = new Map();
  walk(tree, n => {
    const id = n[1].id;
    if (!id) return;
    if (index.has(id)) throw Error('SVG ID 重复 ' + id);
    index.set(id, n);
  });
  return index;
}
const escapeXml = v => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function svgXml(node) {
  if (typeof node === 'string') return escapeXml(node);
  const [tag, attrs, ...children] = node;
  const fields = Object.entries(attrs).map(([k,v]) => {
    const value=escapeXml(v).replace(/[\t\n\r]/g,c=>'&#'+c.charCodeAt(0)+';');
    return ' ' + k + '="' + value + '"';
  }).join('');
  return '<' + tag + fields + '>' + children.map(svgXml).join('') + '</' + tag + '>';
}
const finite = value => typeof value === 'number' && Number.isFinite(value);
export function checkedPose(rig, values) {
  const out = {};
  for (const [name, value] of Object.entries(values)) {
    const p = rig.parameters[name];
    if (!Object.hasOwn(rig.parameters,name) || !finite(value) || value < p.min || value > p.max) throw Error('参数超出范围 ' + name);
    out[name] = value;
  }
  return out;
}

function plan(model,index,cmd) {
  if (!cmd || typeof cmd.op!=='string') throw Error('需要结构化命令');
  if(cmd.op==='form.transfer')cmd=transferKey(model,index,cmd);
  if (cmd.op==='pose') {
    const patch=checkedPose(model.rig,cmd.values);
    return [{scope:'pose',before:{...model.pose},after:{...model.pose,...patch}}];
  }
  if (cmd.op==='surface-depth') {
    const s=model.rig.surfaces.find(s=>s.id===cmd.id);
    if (!s || !finite(cmd.value)) throw Error('深度无效');
    return [{scope:'depth',id:s.id,before:s.depth,after:cmd.value}];
  }
  if (cmd.op==='track') {
    if (!Object.hasOwn(model.rig.parameters,cmd.name)) throw Error('参数轨道无效');
    return [{scope:'track',id:cmd.name,before:model.animation.tracks[cmd.name]??null,after:structuredClone(cmd.keys)}];
  }
  const handlers=[planSettings,planRig,planDriver,planMotion,planModeling,planInkBindings,planStructure,planContactBinding,planExposure,planViewCorrection,planViewKey,planResources,planInterop,planVector];
  let deltas;
  for(const handler of handlers){deltas=handler(model,index,cmd);if(deltas)break;}
  if (!deltas) throw Error('未知文档命令 '+cmd.op);
  return [...captureLegacyAnchors(model,index,cmd),...deltas];
}
function applyDelta(model,index,delta,side) {
  if (applyDataChange(model,delta,side)) return;
  const value=delta[side];
  if (delta.scope==='pose') {model.pose={...value};return;}
  if (delta.scope==='depth') {model.rig.surfaces.find(s=>s.id===delta.id).depth=value;return;}
  if (delta.scope==='track') {
    if (value===null) delete model.animation.tracks[delta.id];else model.animation.tracks[delta.id]=structuredClone(value);
    return;
  }
  if(delta.scope!=='attr') throw Error('未知历史记录 '+delta.scope);
  const attrs=index.get(delta.id)[1];
  if(value===null) delete attrs[delta.key];else attrs[delta.key]=value;
}
export function documentSession(model) {
  if(model.format!=='svg-live2d.studio' || ![1,2].includes(model.version)) throw Error('未知工程版本');
  const index=indexTree(model.source.svg), h=model.history;
  if(!Number.isSafeInteger(model.revision)||model.revision<0||!Array.isArray(h.entries)||!Number.isInteger(h.cursor)||h.cursor<0||h.cursor>h.entries.length) throw Error('工程历史损坏');
  let dirty=false;
  function syncIndex() {
    if(!dirty)return;
    const updated=indexTree(model.source.svg);
    index.clear();for(const [id,n] of updated) index.set(id,n);dirty=false;
  }
  function validate(auditSources=false) {
    syncIndex();validateView(model.view);checkedPose(model.rig,model.pose);validateBindings(model,index);checkInkBindings(model,index);
    validateMotion(model,index);validateDrivers(model);validateModeling(model.rig,index,model.source.svg);checkStructure(model,index);validateResources(model);validateExposure(model,index);validateViewCorrections(model,index,auditSources);validateViewShapes(model.rig);
  }
  validate(true);
  // Version 1 references, geometry and history have their original meaning in version 2.
  model.version=2;
  function apply(d,side) {
    if(d.scope==='attr') syncIndex();
    applyDelta(model,index,d,side);
    if(d.path?.[0]==='source'||(d.scope==='attr'&&d.key==='id')) dirty=true;
  }
  function dispatch(command) {
    if(command.expectRevision!==undefined && command.expectRevision!==model.revision) throw Error('工程版本冲突');
    if(command.expectSourceFingerprint!==undefined && command.expectSourceFingerprint!==sourceFingerprint(model)) throw Error('工程源指纹冲突，请重新检查当前图形、画幅和资源');
    const undo=command.op==='undo',redo=command.op==='redo', side=undo?'before':'after', applied=[];
    try {
      if(undo||redo) {
        const entry=h.entries[undo?h.cursor-1:h.cursor];
        if(!entry) throw Error(undo?'没有可撤销操作':'没有可重做操作');
        for(const d of undo?[...entry.deltas].reverse():entry.deltas) {apply(d,side);applied.push(d);}
      } else {
        const commands=command.op==='batch'?command.commands:[command];
        if(!Array.isArray(commands)||!commands.length) throw Error('需要至少一个编辑命令');
        for(const command of commands) {
          let expanded=[command];
          if(command.op==='structure.bind')expanded=bindingProposal(model,command);
          if(command.op==='structure.bindConnection')expanded=bindContinuation(model,command);
          if(command.op==='structure.bindSourceStroke'){syncIndex();expanded=bindSourceStroke(model,index,command);}
          if(command.op==='structure.bindLimb')expanded=limbContact(model,command);
          if(command.op==='structure.bindFootRegions')expanded=bindFootRegions(model,command);
          if(command.op==='structure.bindFootStack'){syncIndex();expanded=bindFootStack(model,index,command);}
          if(command.op==='structure.attachFootStack'){syncIndex();expanded=attachFootStack(model,index,command);}
          if(command.op==='structure.connection'&&command.status!=='confirmed'){
            const id=command.id??model.structure?.connections?.[command.index]?.id;
            if(id)expanded=[...detachContinuation(model.rig,id),command];
          }
          for(const cmd of expanded){
            syncIndex();
            for(const d of plan(model,index,cmd)) {apply(d,side);applied.push(d);}
          }
        }
      }
      validate();
    } catch(e) {
      for(const d of applied.reverse()) apply(d,undo?'after':'before');
      syncIndex();throw e;
    }
    if(!undo&&!redo&&!applied.length)return model.revision;
    if(undo||redo) h.cursor+=undo?-1:1;
    else {h.entries.splice(h.cursor,h.entries.length-h.cursor,{deltas:applied});h.cursor++;}
    return ++model.revision;
  }
  function inspect(id) {
    const node=index.get(id);
    if(!node)throw Error('找不到 SVG 对象 '+id);
    return {id,tag:node[0],attrs:{...node[1]},children:node.slice(2).filter(Array.isArray).map(n=>({id:n[1].id??null,tag:n[0]})),revision:model.revision};
  }
  function preview(command) {
    const draft=documentSession(structuredClone(model));draft.dispatch(command);
    return {baseRevision:model.revision,revision:draft.model.revision,cursor:draft.model.history.cursor,model:draft.model};
  }
  return {model,index,dispatch,inspect,preview};
}
