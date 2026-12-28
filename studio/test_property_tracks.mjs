import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {makeSkeleton} from './skeleton.mjs';
import {bindSlots} from './modeling-outfits.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);
function fixture(){
  const m=blankProject('附件测试',80,70);
  m.source.svg.push(['g',{id:'art'},...['red','blue','pin','ribbon'].map(id=>['rect',{id,width:'20',height:'10'}])]);
  m.rig.parameters={step:{min:0,max:1,default:0}};m.pose={step:0};
  m.rig.bones=[{id:'root',x:20,y:20,angle:0,length:20,drivers:{x:[{parameter:'step',gain:4}]}},
    {id:'child',parent:'root',x:20,y:0,angle:0,length:9}];
  m.rig.slots=[{id:'hat',choices:{pin:'pin',ribbon:'ribbon'},active:'pin',parameter:'step',stops:[{at:0,choice:'pin'},{at:.5,choice:'ribbon'}]}];
  m.rig.orders=[{id:'paint',parent:'art',targets:['red','blue']}];
  return documentSession(m);
}
function record(s,id,kind,target,channel,keys,clip){
  s.dispatch({op:'property-set',id,clip,value:{kind,target,channel,keys}});
}
test('absolute locals compose with parameter drivers, parent transforms once, signed scale and shear remain finite',()=>{
  const s=fixture(),m=s.model,bone=(channel,keys)=>record(s,channel,'bone','root',channel,keys);
  bone('x',[[.5,20],[1,28]]);bone('angle',[[0,0],[1,90]]);
  bone('scaleX',[[0,1],[1,1.5]]);bone('scaleY',[[0,1],[1,.8]]);bone('shear',[[0,0],[1,10]]);
  assert.equal(propertiesAt(m,.25).bones.root.x,undefined);near(propertiesAt(m,.75).bones.root.x,24);
  const skeleton=makeSkeleton(m.rig)({step:.5},propertiesAt(m,1).bones),world=skeleton.world.get('root'),child=skeleton.world.get('child');
  near(world[4],30);near(world[5],20);near(world[1],1.5);near(world[2],-.8);near(world[3],Math.tan(Math.PI/18)*.8);
  near(child[4],30);near(child[5],50);
  assert.throws(()=>bone('scaleY',[[0,1],[1,-1]]));assert.throws(()=>bone('scaleY',[[0,1],[1,1e-13]]));assert.throws(()=>bone('shear',[[1,90]]));
  const prior=m.revision;assert.throws(()=>record(s,'duplicate','bone','root','x',[[0,0]]));assert.equal(m.revision,prior);
  m.rig.constraints=[{id:'aim',type:'ik',bones:['root','child'],target:[33,39]}];
  bone('scaleX',[[0,1.1]]);
  near(makeSkeleton(m.rig)({step:.5},propertiesAt(m,1).bones).errors.aim,0);
  assert.throws(()=>bone('scaleX',[[0,1.1],[1,-1]]),/奇异/);
});
test('reverse clips use the same fractional layer weights; discrete switches obey the half-weight boundary and hide through outfit substitutions',()=>{
  const s=fixture(),m=s.model;
  record(s,'root','bone','root','angle',[[0,5],[2,25]]);
  record(s,'choice','slot','hat','attachment',[[.5,'ribbon'],[2,null]]);
  record(s,'order','order','paint','sequence',[[.5,['blue','red']],[2,null]]);
  s.dispatch({op:'motion-clip',id:'extra',duration:1});
  record(s,'turn','bone','root','angle',[[0,30],[1,10]],'extra');
  record(s,'choice','slot','hat','attachment',[[0,'pin'],[.6,null]],'extra');
  s.dispatch({op:'motion-layer',id:'reverse',clip:'extra',start:1,end:2,rate:-1,offset:1,weight:1,fadeIn:.5,mode:'add'});
  assert.equal(propertiesAt(m,.499).slots.hat,undefined);assert.equal(propertiesAt(m,.5).slots.hat,'ribbon');
  assert.equal(propertiesAt(m,1.24).slots.hat,'ribbon');assert.equal(propertiesAt(m,1.25).slots.hat,null);
  near(propertiesAt(m,1.25).bones.root.angle,17.5+(30-20*.75)*.5);
  assert.equal(propertiesAt(m,1.5).slots.hat,'pin');assert.deepEqual(propertiesAt(m,.5).orders.paint,['blue','red']);
  m.rig.outfits=[{id:'party',choices:{hat:'ribbon'}}];m.rig.outfitStack=['party'];
  const evaluate=bindSlots(m.rig);assert.equal(evaluate({step:.1},propertiesAt(m,1.25).slots).slots.hat,null);
  assert.equal(evaluate({step:.1},propertiesAt(m,1.5).slots).slots.hat,'ribbon');
  const cmd={op:'property-key',id:'order',time:.75,value:['red','blue']};
  assert.deepEqual(s.preview(cmd).model.animation.propertyTracks[2].keys[1],[.75,['red','blue']]);
  s.dispatch(cmd);s.dispatch({op:'undo'});assert.deepEqual(propertiesAt(m,.75).orders.paint,['blue','red']);s.dispatch({op:'redo'});
  const fresh=documentSession(JSON.parse(JSON.stringify(m)));assert.deepEqual(propertiesAt(fresh.model,.75).orders.paint,['red','blue']);
  assert.throws(()=>fresh.dispatch({...cmd,value:['red','pin']}));assert.throws(()=>fresh.dispatch({op:'property-key',id:'choice',time:.2,value:'absent'}));
});
