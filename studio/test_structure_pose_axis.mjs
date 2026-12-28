import assert from 'node:assert/strict';
import test from 'node:test';
import {poseAxis} from './structure-pose-axis.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {pinPlan,pinChoices} from './structure-pin.mjs';

function art(...nodes){
  const m=blankProject('铰链',256,192);
  m.source.svg.push(...nodes);
  return m;
}
function parts(transform=''){
  return art(['defs',{},['rect',{id:'r',x:'22',y:'14',width:'17',height:'20',rx:'2'}]],
    ['g',{id:'all',transform},['g',{id:'mirror',transform:'translate(47 62) scale(-2 1.3)'},
      ['path',{id:'thread',d:'M4,6q12 7 34 12T58 7l5 2 A9 11 21 0 1 49 3 Z'}],
      ['polygon',{id:'pin',points:'17 40 28 32 23 61'}]],
    ['use',{id:'stud',href:'#r',x:'56',y:'38'}],
    ['ellipse',{id:'cap',cx:'70',cy:'85',rx:'15',ry:'12'}]]);
}
function close(a,b,epsilon=1e-8){assert.ok(Math.abs(a-b)<epsilon,a+' ≠ '+b);}

test('pose draft recovers a rigid pin through reflection, arcs, use, nested groups and separated paints',()=>{
  const first=parts();
  for(const angle of [-179.9,-63,-.8,3,14,67.8,180]){
    const next=parts('rotate('+angle+' 42.25 18.5)');
    for(const ids of [['all'],['thread'],['stud','cap','pin'],['mirror','cap']]){
      const result=poseAxis(first,next,ids);
      close(result.root[0],42.25);close(result.root[1],18.5);
      close(Math.abs(angle)===180?Math.abs(result.angle):result.angle,angle);
      close(result.maxError,0);
      assert.ok(result.count>=4);
    }
  }
});

test('rewritten outlines keep ordered endpoints and controls across relative, smooth and axis-aligned commands',()=>{
  const path=d=>art(['path',{id:'flap',d}]);
  const a=path('M10 10h20v30q10 10 25 5t12 -5Z');
  const b=path('M10 10L10 30L-20 30Q-30 40 -25 55Q-20 70 -20 67Z');
  const r=poseAxis(a,b,['flap']);
  close(r.maxError,0);close(r.angle,90);close(r.root[0],10);close(r.root[1],10);
  const fin=d=>art(['path',{id:'fin',d}]);
  const s=poseAxis(fin('M0 0 A20 10 0 0 1 20 10'),fin('M0 0 A20 10 90 0 1 -10 20'),['fin']);
  close(s.maxError,0);close(s.angle,90);
});

test('pose fit rejects translation, missing targets, CSS geometry, zero length, view changes, deformation and mismatched topology',()=>{
  const a=parts(),fit=(b,ids=['all'])=>poseAxis(a,b,ids);
  assert.throws(()=>fit(parts('translate(60 42)')),/纯平移/);
  assert.throws(()=>fit(parts('rotate(.4)')),/转角/);
  assert.throws(()=>fit(parts('scale(-1 1)')),/刚性|平移/);
  assert.throws(()=>fit(parts('scale(1.3) rotate(9)')),/刚性/);
  assert.throws(()=>fit(parts(),['none']),/同名/);
  assert.throws(()=>fit(parts(),['stud','stud']),/重复/);
  assert.throws(()=>fit({...parts(),view:[0,0,72,24]}),/画幅/);
  const changed=parts();changed.source.svg.at(-1)[2].pop();
  assert.throws(()=>fit(changed),/种类/);
  const css=parts();css.source.svg.at(-1)[1].style='transform: rotate(10deg)';
  assert.throws(()=>fit(css),/CSS/);
  const point=art(['line',{id:'dot',x1:'1',x2:'1'}]);
  assert.throws(()=>poseAxis(point,point,['dot']),/不同位置/);
});

test('pin fit is a draft and shares the existing batch, bind, save and undo command',()=>{
  const initial=art(['rect',{id:'tag',x:'10',y:'20',width:'36',height:'74'}]);
  const before=structuredClone(initial),other=structuredClone(initial);
  other.source.svg.at(-1)[1].transform='rotate(-62.5 36 25)';
  const result=poseAxis(initial,other,['tag']);
  assert.deepEqual(initial,before);
  const doc=documentSession(initial),n=doc.model.revision;
  const cmd=pinPlan(initial,{...result,target:'tag',kind:'accessory',parameter:'hinge'});
  const draft=doc.preview(cmd).model;
  assert.equal(doc.model.revision,n);
  assert.equal(draft.rig.parameters.hinge.max,63);
  assert.equal(draft.rig.parameters.hinge.min,-63);
  doc.dispatch(cmd);assert.equal(doc.model.revision,n+1);
  const opened=documentSession(JSON.parse(JSON.stringify(doc.model)));
  assert.deepEqual(pinChoices(opened.model),pinChoices(draft));
  const [p]=pinChoices(opened.model);close(p.axis.root[0],36);close(p.axis.root[1],25);
  opened.dispatch({op:'undo'});assert.equal(pinChoices(opened.model).length,0);
  opened.dispatch({op:'redo'});assert.deepEqual(pinChoices(opened.model),[p]);
});

test('empty selection discovers moved leaves across a static occluder and ignores color-only edits',()=>{
  function drawing(transform,fill){
    const tag=id=>['g',{id,transform},['path',{id:id+'-inner',d:'M6 10H25V30Z'}]];
    return art(['sodipodi:namedview',{id:'base',zoom:'2.3'}],tag('left'),['rect',{id:'sash',width:'45',height:'13',fill}],tag('right'));
  }
  const initial=drawing('','red'),next=drawing('rotate(-22 25 63)','blue');
  const r=poseAxis(initial,next);
  assert.deepEqual(r.targets,['left-inner','right-inner']);
  close(r.root[0],25);close(r.root[1],63);close(r.angle,-22);
  assert.throws(()=>poseAxis(initial,drawing('','green')),/没有检测/);
  next.source.svg.at(-1)[1].transform='rotate(6 15 72)';
  assert.throws(()=>poseAxis(initial,next),/刚性/);
  assert.deepEqual(poseAxis(initial,next,['right']).targets,['right']);
});
