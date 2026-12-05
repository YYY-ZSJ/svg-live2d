import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,sample} from './model.mjs';
import {resolveDrivers} from './parameter-drivers.mjs';

test('authored mappings run in dependency order after tracks and before consumers',()=>{
  const m=blankProject('two drivers',80,80),doc=documentSession(m);
  const set=(id,min,max)=>({op:'param.set',id,value:{min,max,default:0}});
  doc.dispatch({op:'batch',commands:[set('clock',0,1),set('head',-10,10),set('mouth',0,1),
    {op:'driver.set',source:'head',target:'mouth',keys:[[-10,0],[0,.2],[10,1]]},
    {op:'driver.set',source:'clock',target:'head',keys:[[0,-10],[.5,0],[1,10]]},
    {op:'track',name:'clock',keys:[[0,0,'linear'],[4,1]]}]});
  for(const [t,expected] of [[0,[-10,0]],[1,[-5,.1]],[2,[0,.2]],[3,[5,.6]],[4,[10,1]]]){
    const pose=sample(m,t);
    assert.ok(Math.abs(pose.head-expected[0])<1e-10&&Math.abs(pose.mouth-expected[1])<1e-10);
    assert.deepEqual(resolveDrivers(m.rig,pose),pose);
  }
  const copy=JSON.stringify(m);
  for(const command of [
    {op:'driver.set',source:'mouth',target:'clock',keys:[[0,0],[1,1]]},
    {op:'driver.set',source:'mouth',target:'head',keys:[[0,-10],[1,10]]},
    {op:'driver.set',source:'clock',target:'head',keys:[[1,0],[0,1]]},
    {op:'track',name:'head',keys:[[0,0],[4,10]]},
    {op:'motion-clip',id:'clash',tracks:{head:[[0,0],[1,2]]}},
    {op:'param.remove',id:'head'}]){
    assert.throws(()=>doc.dispatch(command));assert.equal(JSON.stringify(m),copy,command.op);
  }
  const reopened=documentSession(JSON.parse(copy));assert.deepEqual(sample(reopened.model,3),sample(m,3));
  doc.dispatch({op:'driver.remove',target:'mouth'});assert.equal(sample(m,3).mouth,0);
  doc.dispatch({op:'undo'});assert.ok(Math.abs(sample(m,3).mouth-.6)<1e-10);
  doc.dispatch({op:'redo'});assert.equal(sample(m,3).mouth,0);
});
