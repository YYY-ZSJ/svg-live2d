import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {buildKeyform} from './keyforms.mjs';
import {at} from './geometry.mjs';

const verts=[[0,0],[10,0],[10,10],[0,10]],mesh={vertices:verts,triangles:[[0,1,2],[0,2,3]]};
const cmd={op:'form.transfer',id:'R',source:'L',from:[1],at:[1],mirror:{axis:'x',origin:25}};
function scene(){
  const m=blankProject('mirror',50,20);m.rig.parameters={p:{min:0,max:1}};m.pose={p:0};
  m.source.svg.push(...['left','right'].map((id,i)=>['path',{id,transform:'translate('+(i?40:0)+' 0)',d:'M0 0H10V10H0Z'}]));
  m.rig.skins=['left','right'].map(target=>({id:target,target,mesh:structuredClone(mesh)}));
  m.rig.forms=['left','right'].map((target,i)=>({id:i?'R':'L',target,axes:[{parameter:'p',keys:[0,1]}],pivot:i?[2,5]:[3,4],
    keys:i?[]:[{at:[1],value:{move:[1,2],angle:32,scale:[1.2,.8],opacity:.75,offsets:[[0,0],[1,2],[3,-2],[0,1]]}}]}));
  return documentSession(m);
}
function localPoints(form){
  const k=buildKeyform(form)({p:1});return verts.map((p,i)=>at(k.matrix,p.map((n,j)=>n+(k.offsets[i]?.[j]??0))));
}
test('mirrored heterogeneous contours keep source/destination pivots and reverse the material-vertex correspondence',()=>{
  const doc=scene(),before=JSON.stringify(doc.model),forms=doc.model.rig.forms;
  const draft=doc.preview(cmd).model;assert.equal(JSON.stringify(doc.model),before);doc.dispatch(cmd);
  assert.deepEqual(forms[1],draft.rig.forms[1]);
  const expected=localPoints(forms[0]),mirrored=localPoints(forms[1]),map=[1,0,3,2];
  mirrored.forEach(([x,y],i)=>assert.ok(Math.hypot(x-(10-expected[map[i]][0]),y-expected[map[i]][1])<1e-10));
  assert.equal(forms[1].keys[0].value.opacity,.75);
  const reopened=documentSession(JSON.parse(JSON.stringify(doc.model)));reopened.dispatch({op:'undo'});
  assert.deepEqual(reopened.model.rig.forms[1].keys,[]);reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.rig.forms,forms);
});
test('local strength modifies only specified destination material vertices; ambiguous correspondence fails atomically',()=>{
  const doc=scene(),source=localPoints(doc.model.rig.forms[0]);
  doc.dispatch({...cmd,vertices:[2],weight:.3});
  const to=doc.model.rig.forms[1],points=localPoints(to);points.forEach((p,i)=>{if(i!==2)assert.deepEqual(p,verts[i]);});
  assert.ok(Math.abs(points[2][0]-(10+.3*((10-source[3][0])-10)))<1e-10);assert.equal(to.keys[0].value.opacity,1);
  const before=JSON.stringify(doc.model);
  for(const patch of [{weight:2},{vertices:[5]},{vertexMap:[0,1,2,2]},{mirror:{axis:'x',origin:24}},{at:[.2]}]){
    assert.throws(()=>doc.dispatch({...cmd,...patch}));assert.equal(JSON.stringify(doc.model),before);
  }
  doc.dispatch({...cmd,mirror:{axis:'x',origin:24},vertexMap:[1,0,3,2]});
});
