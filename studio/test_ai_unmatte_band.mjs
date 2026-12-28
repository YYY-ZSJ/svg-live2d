import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {at,mul} from './geometry.mjs';
import {parseTransform} from './vector-transform.mjs';

const band=[203,133,251,133];
const edit=(keepBand=band)=>({id:'hem',unmatte:{paper:'#f5efe1',keepBand}});
function sleeve(transform='translate(19 16)'){
  const m=blankProject('斜向色带',340,218);
  m.source.svg.push(['g',{id:'cape',transform},
    ['path',{id:'hem',transform:'translate(5 0) scale(.8 1)',fill:'#a6acaa',stroke:'#246',d:'M50 115H320V119H50Z'}]]);
  const s=documentSession(m);
  return prepareEdit(s,{rig:[{id:'arm',root:[67,98],targets:['cape']}]}).draft.model;
}

test('保护条带只增加原生渐变，保留原路径、绑骨和叠绘顺序，重开可整批撤回',()=>{
  const model=sleeve(),s=documentSession(model),before=structuredClone(model);
  const result=prepareEdit(s,{paint:[edit()]});
  const expected={op:'gradient.set',id:'hem-paper',target:'hem',type:'linearGradient',units:'userSpaceOnUse',
    transform:'matrix(1.25 0 0 1 -30 -16)',coords:{x1:179,y1:133,x2:275,y2:133},
    stops:[{offset:.25,color:'#001f3652'},{offset:.25,color:'#a6acaa'},{offset:.75,color:'#a6acaa'},{offset:.75,color:'#001f3652'}]};
  assert.deepEqual(result.command.commands,[expected]);
  assert.deepEqual(result.draft.model,prepareEdit(s,{ops:[expected]}).draft.model);
  assert.deepEqual(result.command,prepareEdit(s,{paint:[edit([251,133,203,133])]}).command);
  assert.deepEqual(s.model,before);
  const opened=documentSession(JSON.parse(JSON.stringify(result.draft.model)));
  const original=structuredClone(s.index.get('cape'));
  original[2][1].fill='url(#hem-paper)';
  assert.deepEqual(opened.index.get('cape'),original);
  assert.deepEqual(opened.model.rig,before.rig);
  opened.dispatch({op:'undo'});assert.deepEqual(opened.model.source,before.source);
  opened.dispatch({op:'redo'});assert.deepEqual(opened.model.source,result.draft.model.source);
});

test('旋转、镜像和错切下两条边界在原画坐标中均垂直于指定轴',()=>{
  for(const transform of ['translate(40 9) skewY(22) scale(.5 2)','rotate(-27 150 74) scale(-1.25 .8)','matrix(1.2 .4 1.3 -.8 18 17)']){
    const s=documentSession(sleeve(transform)),axis=[5,4,14,10];
    const {coords,transform:paint}=prepareEdit(s,{paint:[edit(axis)]}).command.commands[0];
    const {x1,y1,x2,y2}=coords;
    const source=mul(parseTransform(transform),parseTransform(s.index.get('hem')[1].transform));
    const world=mul(source,parseTransform(paint));
    for(const [u,p] of [[.25,[5,4]],[.75,[14,10]]])for(const d of [-1,0,1]){
      const q=[x1+u*(x2-x1)-6*d,y1+u*(y2-y1)+9*d],actual=at(world,q);
      assert.ok(Math.hypot(actual[0]-p[0]+6*d,actual[1]-p[1]-9*d)<1e-10);
    }
  }
});

test('既有渐变不被改写，未知坐标和半透明原色均拒绝',()=>{
  const m=sleeve();
  m.source.svg.push(['defs',{},['linearGradient',{id:'hem-paper'},['stop',{offset:'0','stop-color':'white'}]]]);
  const s=documentSession(m),result=prepareEdit(s,{paint:[edit()]}),id=result.command.commands[0].id;
  assert.notEqual(id,'hem-paper');
  const reopened=documentSession(result.draft.model);
  assert.deepEqual(reopened.index.get('hem-paper'),s.index.get('hem-paper'));
  assert.equal(reopened.index.get('hem')[1].fill,'url(#'+id+')');
  for(const value of [null,[],[0,1,0,1],[0,1,2],[0,1,2,Infinity],['0',1,2,3]])
    assert.throws(()=>prepareEdit(s,{paint:[edit(value)]}),/keepBand/);
  const tag=edit();tag.unmatte.autofit=true;
  assert.throws(()=>prepareEdit(s,{paint:[tag]}),/autofit/);
  assert.throws(()=>prepareEdit(s,{paint:[{id:'hem',attrs:{fill:'#a6acaa50'}},edit()]}),/不透明/);
  assert.equal(s.index.get('hem')[1].fill,'#a6acaa');
});

test('多片共用原画边界，局部坐标退化时整批拒绝',()=>{
  const m=sleeve();
  m.source.svg.push(['rect',{id:'edge',x:'180',y:'131',width:'100',height:'6',fill:'#777'}]);
  const s=documentSession(m),before=structuredClone(s.model);
  const paint=[{ids:['edge','hem'],unmatte:edit().unmatte}];
  const [edge,hem]=prepareEdit(s,{paint}).command.commands;
  assert.deepEqual(edge.coords,hem.coords);
  assert.equal(edge.transform,undefined);
  assert.equal(hem.transform,'matrix(1.25 0 0 1 -30 -16)');
  assert.equal(edge.stops[1].color,'#777');
  assert.equal(hem.stops[1].color,'#a6acaa');
  assert.deepEqual(s.model,before);
  const z=documentSession(structuredClone(s.model));
  z.index.get('hem')[1].transform='scale(0 1)';
  const untouched=structuredClone(z.model);
  assert.throws(()=>prepareEdit(z,{paint}),error=>error.at==='paint[0].hem.fill'&&/坐标系退化/.test(error.message));
  assert.deepEqual(z.model,untouched);
});
