import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {readSource} from './face-plan.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {prepareEdit} from './ai-task.mjs';
import {regularCage,signedArea} from './keyforms.mjs';
import {automaticWeights} from './skeleton.mjs';
import {at} from './geometry.mjs';

const bounds=[-8,-4,32,16],localToRoot=[-2,0,0,.5,91,44];
const request={op:'skin.auto',value:{id:'wrist',target:'patch'},bounds,localToRoot};
function session(){
  const m=modelingFixture();
  m.source.svg.push(['g',{id:'patch',transform:'matrix('+localToRoot.join(' ')+')'},
    ['path',{id:'edge',d:'M-8 -4H24V12H-8Z'}]]);
  return documentSession(m);
}

test('局部切线与等距轴混用，分配权重前应用局部到原画的反射和非等比缩放',()=>{
  for(const [cols,rows] of [[[0,4],2],[2,[-2,4]],[[0,4],[-2,4]],[2,2]]){
    const s=session(),start=structuredClone(s.model.rig);
    const xs=cols===2?[-8,8,24]:[-8,0,4,24],ys=rows===2?[-4,4,12]:[-4,-2,4,12];
    const mesh=regularCage(...bounds,xs.length-1,ys.length-1);
    mesh.vertices=ys.flatMap(y=>xs.map(x=>[x,y]));
    const command={...request,cols,rows},copy=structuredClone(command);
    s.dispatch(command);
    assert.deepEqual(command,copy);
    const chosen=s.model.rig.skins.at(-1);
    assert.deepEqual(chosen.mesh,mesh);
    assert.deepEqual(chosen.vertexWeights,automaticWeights(start.bones,mesh.vertices.map(p=>at(localToRoot,p))));
    const explicit=session();
    explicit.dispatch({...request,mesh});
    assert.deepEqual(chosen,explicit.model.rig.skins.at(-1));
    const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));
    reopened.dispatch({op:'undo'});assert.deepEqual(reopened.model.rig,start);
    reopened.dispatch({op:'redo'});assert.deepEqual(reopened.model.rig,s.model.rig);
  }
});

test('一轴最多 32 格，异常切线、完整网格冲突和退化三角形均不写入',()=>{
  const s=session(),before=structuredClone(s.model),mesh=regularCage(...bounds);
  const positions=Array.from({length:31},(_,i)=>i-7);
  const bad=[[],[-8],[24],[-9,2],[1,25],[1,1],[1,0],[null],[NaN],[Infinity],['4'],Array(1),
    [0,[1]],[-7.999999999999999],[...positions,23.5],0,33,1.5];
  for(const cols of bad)assert.throws(()=>s.dispatch({...request,cols}),/切线|网格|面积/);
  for(const item of [{mesh},{value:{...request.value,mesh}},{bounds:[0,0,0,1]},{bounds:null},{rows:[12]}])
    assert.throws(()=>s.dispatch({...request,cols:[1],...item}),/切线|边界/);
  assert.deepEqual(s.model,before);
  s.dispatch({...request,cols:positions,rows:1});
  assert.equal(s.model.rig.skins.at(-1).mesh.triangles.length,64);
});

test('切线网格同样保护已锁定的权重和依赖旧网格的关键形',()=>{
  const s=session();
  s.dispatch(request);
  s.dispatch({op:'skin.lock',id:'wrist',bone:'upper',vertices:[0],locked:true});
  const before=structuredClone(s.model);
  assert.throws(()=>s.dispatch({...request,rows:[-2,4]}),/解锁/);
  assert.throws(()=>s.dispatch({...request,value:{id:'woven',target:'sleeve'},rows:[0,2]}),/网格/);
  assert.deepEqual(s.model,before);
});

test('rig.targets.grid 同时支持局部 bounds 和自动测量，保留旧整数默认网格',()=>{
  const load=ext=>JSON.parse(readFileSync(new URL('examples/ai-arm.'+ext+'.json',import.meta.url)));
  for(const explicit of [true,false]){
    const build=grid=>{
      const s=documentSession(load('svgrig')),job=load('rig');
      job.rig.targets[0]={id:'sleeve',grid,...explicit&&{bounds:[-10,-20,130,40]}};
      return prepareEdit(s,job).draft.model.rig.skins[0];
    };
    const picked=build([[48,58,64],[-3,1,6]]);
    assert.equal(picked.mesh.triangles.length,32);
    assert.deepEqual(picked.mesh.vertices[12],[58,1]);
    assert.deepEqual(build(undefined),build([6,3]));
    assert.throws(()=>build([[20,30],[500]]),/rows\[0\]/);
  }
});

test('绶带只在弯曲处加密，重开后同轨审片 37 帧，原画和金饰绑定不变',()=>{
  const read=name=>readSource(fileURLToPath(new URL('examples/find-unmatte/'+name,import.meta.url)));
  const edit=(m,id)=>prepareEdit(documentSession(m),read(id+'.json')).draft.model;
  const prior=['turn','fix','ribbon','ribbon-ease'].reduce(edit,read('cuff.svg'));
  const opened=documentSession(JSON.parse(JSON.stringify(edit(prior,'ribbon-cuts'))));
  const {model}=opened;
  assert.deepEqual(model.source,prior.source);
  assert.deepEqual(model.animation,prior.animation);
  assert.deepEqual(model.rig.bones,prior.rig.bones);
  const untouched=m=>m.rig.skins.filter(v=>v.id!=='tie.ribbon');
  assert.deepEqual(untouched(model),untouched(prior));
  const sample=materialSamples(model,new Set(['tie.ribbon']),true);
  for(let i=0;i<=36;i++){
    const [{state,skin}]=sample(i/24,frame=>assert.deepEqual(frame.folded,{}));
    assert.equal(skin.mesh.triangles.length,190);
    for(const f of skin.mesh.triangles){
      const ratio=signedArea(f.map(j=>state.points[j]))/signedArea(f.map(j=>skin.mesh.vertices[j]));
      assert.ok(ratio>.589);
    }
  }
  opened.dispatch({op:'undo'});
  assert.deepEqual(opened.model.rig,prior.rig);
});
