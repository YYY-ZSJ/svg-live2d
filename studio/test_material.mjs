import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {materialSampler,neutralColor} from './material-model.mjs';
function fixture(){
  const model=blankProject('材质测试',40,30);model.source.svg.push(['rect',{id:'fabric',width:'20',height:'30'}]);
  const s=documentSession(model);s.dispatch({op:'param.set',id:'warm',value:{min:0,max:1,default:0}});
  return s;
}
const value=(s,v,time)=>materialSampler(s.model)({warm:v},time==null?{}:{animation:true,time}).get('fabric');
const layer=(s,owner,id,keys,extra={})=>s.dispatch({op:'material-set',owner,id,clip:'reverse',value:{target:'fabric',...extra,keys}});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);

test('optional parameter channels, direct timed keys, reverse/weighted clips and ordered addition share the stored coefficients',()=>{
  const s=fixture();
  layer(s,'parameter','warmth',[{at:0},{at:1,multiply:[.5,1,1],add:[.3,0,0],alpha:.6}],{parameter:'warm'});
  assert.deepEqual(value(s,0),neutralColor);near(value(s,.5)[0],.75);near(value(s,.5)[3],.15);near(value(s,.5)[6],.8);
  layer(s,'master','flash',[{at:0,curve:'step'},{at:1,add:[0,.4,0]}]);
  assert.equal(value(s,0,.95)[4],0);near(value(s,0,1)[4],.4);
  s.dispatch({op:'motion-clip',id:'reverse',duration:1});
  layer(s,'clip','color',[{at:0},{at:1,multiply:[2,1,1],alpha:0}]);
  s.dispatch({op:'motion-layer',id:'take',clip:'reverse',start:1,end:2,rate:-1,offset:1,weight:.5,mode:'add'});
  let actual=value(s,1,1);near(actual[0],.75);near(actual[3],.45);near(actual[4],.4);near(actual[6],.3);
  actual=value(s,1,1.5);near(actual[0],.625);near(actual[3],.375);near(actual[6],.45);
  s.dispatch({op:'motion-layer',id:'take',weight:0});near(value(s,1,1.5)[0],.5);
});
test('key replacement, reject inconsistent targets/ranges, preview, undo, reopen and remove',()=>{
  const s=fixture();layer(s,'master','color',[{at:0},{at:1}]);
  const c={op:'material-key',owner:'master',id:'color',at:1,value:{add:[.2,.25,.1],alpha:0}};
  assert.equal(s.preview(c).model.animation.materials[0].keys[1].alpha,0);assert.equal(value(s,0,1)[6],1);
  s.dispatch(c);near(value(s,0,1)[4],.25);const revision=s.model.revision;
  assert.throws(()=>s.dispatch({...c,at:6}));assert.throws(()=>s.dispatch({...c,value:{multiply:[1,1,NaN]}}));
  assert.throws(()=>layer(s,'parameter','bad',[{at:0}],{parameter:'no'}));assert.equal(s.model.revision,revision);
  s.dispatch({op:'undo'});assert.equal(value(s,0,1)[6],1);s.dispatch({op:'redo'});
  const reopen=documentSession(JSON.parse(JSON.stringify(s.model)));near(value(reopen,0,1)[6],0);
  reopen.dispatch({op:'material-remove',owner:'master',id:'color'});assert.equal(value(reopen,0,1),undefined);
});
