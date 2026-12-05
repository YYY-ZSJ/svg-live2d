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
const pathTokens = /[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
const arities = {M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0};
// Expose explicit coordinate pairs in absolute segments. Keep untouched letters, spacing and coordinates verbatim.
export function pointsOf(d) {
  const tokens = [...d.matchAll(pathTokens)], points = [];
  let i = 0, cmd;
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i][0])) cmd = tokens[i++][0];
    if (!cmd || !(cmd.toUpperCase() in arities)) throw Error('无法解析路径命令');
    const size = arities[cmd.toUpperCase()];
    if (!size) { cmd = null; continue; }
    const pack = tokens.slice(i, i + size);
    if (pack.length !== size || pack.some(t => !Number.isFinite(+t[0]))) throw Error('路径坐标数量不符');
    if (cmd === cmd.toUpperCase() && !['H','V'].includes(cmd)) {
      const start = cmd === 'A' ? 5 : 0;
      for (let j = start; j < size; j += 2) {
        const [x,y] = pack.slice(j,j+2);
        points.push({x:+x[0],y:+y[0],cmd,kind:j+2<size?'handle':'point',span:[x.index,x.index+x[0].length,y.index,y.index+y[0].length]});
      }
    }
    i += size;
  }
  return points;
}
const finite = value => typeof value === 'number' && Number.isFinite(value);
export function checkedPose(rig, values) {
  const out = {};
  for (const [name, value] of Object.entries(values)) {
    const p = rig.parameters[name];
    if (!p || !finite(value) || value < p.min || value > p.max) throw Error('参数超出范围 ' + name);
    out[name] = value;
  }
  return out;
}
export function sample(model, seconds) {
  if (!finite(seconds)) throw Error('时间无效');
  const t = Math.max(0, Math.min(model.animation.duration, seconds)), out = {...model.pose};
  for (const [name, keys] of Object.entries(model.animation.tracks)) {
    const j = keys.findIndex(([time]) => time >= t);
    if (j <= 0) { out[name] = keys[j===0?0:keys.length-1][1]; continue; }
    const [a,b] = keys.slice(j-1,j+1), f = (t-a[0])/(b[0]-a[0]), u = f*f*(3-2*f);
    out[name] = a[1]+u*(b[1]-a[1]);
  }
  return out;
}
const styles = new Set(['fill','stroke','stroke-width','opacity','fill-opacity','stroke-opacity','stop-color']);
function validStyle(name, value) {
  if (!styles.has(name) || typeof value !== 'string') throw Error('不支持的样式');
  if (['stroke-width','opacity','fill-opacity','stroke-opacity'].includes(name)) {
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(value) || (name!=='stroke-width' && +value>1)) throw Error('样式数值无效');
  } else if (!/^(?:#[a-f\d]{3,8}|[a-z]+|url\(#[\w:.-]+\))$/i.test(value)) throw Error('颜色或本地资源引用无效');
}
function changeFor(m, index, cmd) {
  if (cmd.op === 'surface-depth') {
    const s = m.rig.surfaces.find(s=>s.id===cmd.id);
    if (!s || !finite(cmd.value) || Math.abs(cmd.value)>=m.rig.projection.focal/2) throw Error('深度无效');
    return {scope:'depth', id:s.id, before:s.depth, after:cmd.value};
  }
  if (cmd.op === 'track') {
    if (!m.rig.parameters[cmd.name] || !Array.isArray(cmd.keys) || !cmd.keys.length) throw Error('参数轨道无效');
    let last=-1;
    for (const pair of cmd.keys) {
      if (!Array.isArray(pair) || pair.length!==2 || !finite(pair[0]) || pair[0]<0 || pair[0]<=last || pair[0]>m.animation.duration) throw Error('关键帧时间无效');
      checkedPose(m.rig,{[cmd.name]:pair[1]});last=pair[0];
    }
    return {scope:'track',id:cmd.name,before:m.animation.tracks[cmd.name]??null,after:structuredClone(cmd.keys)};
  }
  if (cmd.op === 'pose') {
    const patch = checkedPose(m.rig,cmd.values);
    return {scope:'pose', before:{...m.pose}, after:{...m.pose,...patch}};
  }
  const node = index.get(cmd.id);
  if (!node) throw Error('找不到对象 ' + cmd.id);
  const a = node[1];
  if (cmd.op === 'style') {
    validStyle(cmd.name,cmd.value);
    if (cmd.value.startsWith('url(') && !index.has(cmd.value.slice(5,-1))) throw Error('样式资源不存在');
    return {scope:'attr', id:cmd.id,key:cmd.name,before:a[cmd.name]??null,after:cmd.value};
  }
  if (cmd.op !== 'point' || node[0]!=='path' || !Number.isInteger(cmd.index) || !finite(cmd.x) || !finite(cmd.y)) throw Error('路径编辑命令无效');
  const p = pointsOf(a.d)[cmd.index];
  if (!p) throw Error('控制点不存在');
  const [s,e,u,v] = p.span, d = a.d;
  // Spaces also delimit adjacent signed SVG numbers when a replacement changes sign.
  return {scope:'attr',id:cmd.id,key:'d',before:d,after:d.slice(0,s)+' '+cmd.x+' '+d.slice(e,u)+' '+cmd.y+' '+d.slice(v)};
}
function applyDelta(model, index, delta, side) {
  const value = delta[side];
  if (delta.scope==='pose') { model.pose={...value}; return; }
  if (delta.scope==='depth') {model.rig.surfaces.find(s=>s.id===delta.id).depth=value;return;}
  if (delta.scope==='track') {
    if (value===null) delete model.animation.tracks[delta.id]; else model.animation.tracks[delta.id]=value;
    return;
  }
  const attrs=index.get(delta.id)[1];
  if (value===null) delete attrs[delta.key]; else attrs[delta.key]=value;
}
export function documentSession(model) {
  if (model.format!=='svg-live2d.studio' || model.version!==1) throw Error('未知工程版本');
  const index=indexTree(model.source.svg), h=model.history;
  if (!Number.isInteger(h.cursor) || h.cursor<0 || h.cursor>h.entries.length) throw Error('工程历史损坏');
  checkedPose(model.rig,model.pose);
  function dispatch(command) {
    if (command.expectRevision!==undefined && command.expectRevision!==model.revision) throw Error('工程版本冲突');
    if (command.op==='undo' || command.op==='redo') {
      const undo=command.op==='undo', ix=undo?h.cursor-1:h.cursor;
      if (ix<0 || ix>=h.entries.length) throw Error(undo?'没有可撤销操作':'没有可重做操作');
      const deltas=h.entries[ix].deltas;
      for (const d of undo?[...deltas].reverse():deltas) applyDelta(model,index,d,undo?'before':'after');
      h.cursor+=undo?-1:1;
    } else {
      const commands=command.op==='batch'?command.commands:[command], deltas=[];
      if (!Array.isArray(commands) || !commands.length) throw Error('空操作');
      try {
        for (const c of commands) {
          const d=changeFor(model,index,c);
          applyDelta(model,index,d,'after'); deltas.push(d);
        }
      } catch(e) {
        for (const d of deltas.reverse()) applyDelta(model,index,d,'before');
        throw e;
      }
      h.entries.splice(h.cursor, h.entries.length-h.cursor, {deltas});
      h.cursor++;
    }
    return ++model.revision;
  }
  return {model,index,dispatch};
}
