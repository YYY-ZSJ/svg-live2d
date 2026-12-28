import assert from 'node:assert/strict';
import test from 'node:test';
import {prepareEdit} from './ai-task.mjs';
import {checkWeights,queryWeights} from './ai-weights.mjs';
import {materialSamples} from './ai-weights-plan.mjs';
import {strokeGrid} from './ai-weights-pick.mjs';
import {at,invert} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {lockedAt} from './skin-weights.mjs';

const copy=m=>JSON.parse(JSON.stringify(m)),grid=[9,4],turn=60;
function glove({angle=turn,ratio=.2,parent=false}={}){
  const m=blankProject('刚性手套',220,135),weights={wrist:1-ratio,arm:ratio};
  const panel=['rect',{id:'panel',x:0,y:0,width:100,height:40,fill:'#357793'}];
  m.rig.bones=['wrist','arm'].map(id=>({id,x:50,y:20,angle:0,length:30}));
  m.rig.skins=[{id:'hand',target:'panel',weights},
    {id:'edge',target:'rim',mesh:regularCage(-2,-2,54,24,...grid),weights:{...weights}},
    {id:'star',target:'star',weights:{wrist:1}}];
  if(parent){
    const matrix=[-1.25,.15,0,.8,98,40];
    panel[1].transform='matrix('+invert(matrix).join(' ')+')';
    m.source.svg.push(['g',{id:'holder',transform:'matrix('+matrix.join(' ')+')'},panel]);
    m.rig.skins.push({id:'holder',target:'holder',weights:{wrist:.78,arm:.22}});
  }else m.source.svg.push(panel);
  m.source.svg.push(['rect',{id:'rim',x:0,y:0,width:50,height:20,transform:'scale(2)'}],
    ['circle',{id:'star',cx:150,cy:82,r:22}]);
  m.animation={duration:1,loop:false,tracks:{},propertyTracks:[
    {id:'turn',target:'arm',kind:'bone',channel:'angle',keys:[[0,0],[.5,angle],[1,0]]}]};
  return documentSession(m);
}

// At half a second the wrist stays put and the arm rotates about [50,20].
function posed(x,y,share=.2){
  const a=turn*Math.PI/180,c=Math.cos(a)-1,s=Math.sin(a);
  return [x+share*((x-50)*c-(y-20)*s),y+share*((x-50)*s+(y-20)*c)];
}
const stroke={id:'panel',bone:'arm',at:.5,path:[posed(-4,8),posed(20,20),posed(56,20)],
  pressures:[.15,.9,.3],radius:6,weight:.22,grid};
const preview=(s,value=stroke,options={})=>prepareEdit(s,{weights:{stroke:value,strict:true,fps:10,...options}});

test('显式加网 · 反射与混合骨父组下从画布回刷，笔压插值，未命中点保持原绑定，一次撤销',()=>{
  const ref=preview(glove()).draft.model;
  const s=glove({parent:true}),before=copy(s.model);
  const {command,draft,result}=preview(s);
  assert.deepEqual(s.model,before);
  assert.equal(result.commands,1);
  assert.deepEqual(result.weights.stroke.grid,grid);
  const [hand]=draft.model.rig.skins;
  assert.deepEqual(hand.weights,before.rig.skins[0].weights);
  assert.deepEqual(draft.model.rig.skins.slice(1),before.rig.skins.slice(1));
  assert.deepEqual(draft.model.animation,before.animation);
  assert.deepEqual(draft.model.source,before.source);
  const sample=model=>materialSamples(model,new Set(['hand']))(.5)[0].state;
  const a=sample(ref),b=sample(draft.model);
  for(const [i,[x,y]] of hand.mesh.vertices.entries()){
    const row=hand.vertexWeights[i];
    if(y>=32||x>=68)assert.deepEqual(row,hand.weights);
    if(y===20&&x>=20&&x<=56){
      const pressure=.9-.6*(x-20)/36;
      assert.ok(Math.abs(row.arm-(.2+.02*pressure))<1e-12);
    }
    const [u,v]=at(b.base,b.points[i]),[j,k]=at(a.base,a.points[i]),p=posed(x,y,row.arm);
    assert.ok(Math.hypot(j-u,k-v)<1e-10);
    assert.ok(Math.hypot(u-p[0],v-p[1])<1e-10);
  }
  s.dispatch(command);
  const opened=documentSession(copy(s.model));
  opened.dispatch({op:'undo'});
  assert.deepEqual(opened.model.rig,before.rig);
  opened.dispatch({op:'redo'});
  assert.deepEqual(opened.model.rig,draft.model.rig);
});

test('同笔先锁再刷 · 不同材料尺度的两层按相同画布范围加权，新网格和旧网格都保留锁点',()=>{
  const s=glove(),also=['rim'],lock={id:'hand',bone:'arm',at:.5,pick:posed(20,20),radius:2,locked:true,also};
  const {draft,result}=preview(s,{...stroke,also},{lock});
  assert.equal(result.weights.lock.vertices,2);
  assert.equal(result.weights.stroke.meshes,2);
  const [hand,edge]=draft.model.rig.skins;
  for(const [i,[x,y]] of hand.mesh.vertices.entries()){
    const held=x===20&&y===20;
    assert.equal(lockedAt(hand,'arm',i),held);
    assert.equal(lockedAt(edge,'arm',i),held);
    if(held)assert.deepEqual(hand.vertexWeights[i],hand.weights);
    assert.ok(Math.abs(hand.vertexWeights[i].arm-edge.vertexWeights[i].arm)<1e-12);
  }
});

test('刚性网格 · 明示才加网，已有网格、错误尺寸、独立子件、不可度量及只改到旁件均拒写',()=>{
  const s=glove(),{grid:ignored,...plain}=stroke,before=copy(s.model);
  assert.throws(()=>preview(s,plain),e=>/刚性绑定/.test(e.message)&&e.hint.includes('grid'));
  assert.throws(()=>queryWeights(s.model,{id:'hand',material:[8,8]}),/刚性绑定/);
  assert.throws(()=>preview(s,{...stroke,id:'rim'}),/已有网格/);
  for(const bad of [true,[5],[1,0],[33,4]])assert.throws(()=>preview(s,{...stroke,grid:bad}),/grid|控制笼/);
  assert.deepEqual(s.model,before);
  const nested=glove({parent:true});
  assert.throws(()=>preview(nested,{...stroke,id:'holder',weight:.23}),/独立骨骼附件/);
  const css=glove();css.index.get('panel')[1].style='transform:scale(2)';
  assert.throws(()=>preview(css),/CSS/);
  const other=glove();other.index.get('panel')[1].transform='translate(104 0)';
  assert.throws(()=>preview(other,{...stroke,also:['rim']}),/没有改变新网格/);
  assert.equal(other.model.rig.skins[0].mesh,undefined);
});

test('刚性网格 · 无翻面仍可能触发防翻推开远端，按采样时刻拒写',()=>{
  const s=glove({angle:165,ratio:.5}),before=copy(s.model);
  const pen={id:'hand',bone:'arm',grid,at:0,path:[[20,20],[30,20]],radius:10,weight:.501};
  const base=strokeGrid(s.model,pen).target;
  const sample=raw=>materialSamples(base,new Set(['hand']),raw)(.5)[0].state.points.at(-1);
  const [x,y]=sample(true),[u,v]=sample(false);
  assert.ok(Math.hypot(x-u,y-v)>1);
  assert.throws(()=>checkWeights(base,{stroke:pen,fps:10}),/0\.5 秒.*防翻/);
  for(const strict of [false,true])assert.throws(()=>preview(s,pen,{strict}),e=>e.at==='weights.stroke.grid'&&/0\.5 秒.*防翻/.test(e.message));
  assert.deepEqual(s.model,before);
});
