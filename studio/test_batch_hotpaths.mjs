import test from 'node:test';
import assert from 'node:assert/strict';
import {overlayPage} from './atlas-layout.mjs';
import {outlineControls,bindOutline} from './outline-forms.mjs';
import {outlineBox} from './batch-gradient.mjs';
import {pathSegments} from './path-data.mjs';
import {propertySampler} from './property-sampler.mjs';
import {blankProject} from './project-settings.mjs';
import {loadModel} from './web-runtime.mjs';

test('冻结采样保持混合、掩码和单精度时刻，编辑器仍可改动骨架和关键帧',()=>{
  const m=blankProject('采样',100,100);
  m.rig.bones=[{id:'arm',x:10,scaleY:2,shear:5}];
  const row=(channel,keys)=>({kind:'bone',target:'arm',channel,keys});
  const tracks=[row('x',[[.3,20],[1,24]]),row('scaleY',[[0,-3],[1,-5]]),row('shear',[[0,5],[1,35]])];
  tracks[0].timePrecision='float32';
  m.animation.propertyTracks=[row('angle',[[0,0],[1,90]])];
  m.animation.clips=[{id:'wave',duration:1,propertyTracks:tracks}];
  const live=propertySampler(m),bound=propertySampler(loadModel(m));
  const layer=local=>({local,clip:'wave',weight:.5,mode:'add'});
  for(const t of [.3,Math.fround(.3),1,.46,.12]){
    const mix=[layer(t),{...layer(t),mode:'override',weight:.35,mask:new Set(['arm'])}];
    assert.deepEqual(bound(t,mix),live(t,mix));
    assert.deepEqual(bound(t,[{...layer(t),mask:new Set()}]),live(t));
  }
  bound(.5,[layer(1)]).bones.arm.x=0;
  assert.equal(bound(.5,[layer(1)]).bones.arm.x,17);
  m.rig.bones[0]={id:'arm',x:14,scaleY:2,shear:5};
  tracks[1].keys[1][1]=-11;
  const after=live(.5,[layer(1)]).bones.arm;
  assert.equal(after.x,19);
  assert.equal(after.scaleY,-4.5);
  assert.equal(bound(.5,[layer(1)]).bones.arm.scaleY,-1.5);
});

test('起笔、隐式柄和闭合后相对命令的直接轮廓与序列化 SVG 一致',()=>{
  const d='m3 4h10v8s5 1 7 8t9 -3z m5 10q10 2 20 0t30 4z';
  const refs=[[0,'end'],[1,'end'],[3,'c1'],[4,'q'],[6,'end'],[7,'q']];
  const form=(parameter,by)=>({refs,axes:[{parameter,keys:[0,1]}],
    keys:[{at:[1],value:{offsets:refs.map((_,i)=>[by,i*2])}}]});
  const forms=[form('a',3),form('b',-4)],draw=bindOutline(d,forms),curve=outlineControls(d,forms);
  for(const pose of [{a:.25,b:1},{a:0,b:0},{a:1,b:.5},{a:0,b:0}]){
    const svg=draw(pose);
    assert.equal(curve.apply(pose),svg!==d);
    const parsed=pathSegments(svg);
    assert.deepEqual(outlineBox(curve.segments),outlineBox(svg));
    for(const [i,s] of curve.segments.entries())for(const key of ['from','end','c1','c2','q']){
      assert.deepEqual(s[key],parsed[i][key],i+' '+key);
    }
  }
});

test('大小不同的单元保留每级边距、原索引与单页上限',()=>{
  const layers=[[7,15],[51,65],[13,8],[45,41],[29,8],[4,17]].map(([width,height])=>({width,height}));
  const edge=8,page=overlayPage(layers,160,edge);
  assert.ok(page.width<=160&&page.height<=160);
  assert.equal(page.regions.length,layers.length);
  const occupied=new Set();
  for(const {x,y,width,height,name} of page.regions){
    assert.ok(width>=layers[name].width&&height>=layers[name].height);
    assert.ok([x,y,width,height].every(n=>n%edge===0));
    for(let u=x-edge;u<x+width+edge;u+=edge)for(let v=y-edge;v<y+height+edge;v+=edge){
      assert.ok(u>=0&&v>=0&&u<page.width&&v<page.height);
      const key=v*page.width+u;
      assert.ok(!occupied.has(key));occupied.add(key);
    }
  }
  assert.throws(()=>overlayPage(layers,87,edge),/单页上限/);
  assert.throws(()=>overlayPage(Array(5).fill({width:48,height:48}),128,edge),/单页上限/);
});
