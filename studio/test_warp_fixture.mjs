import {curveFixture} from './test_modeling_curve_fixture.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';

export function warpFixture(){
  const m=modelingFixture(),session=documentSession(m);
  const axes=['turn','bend'].map(parameter=>({parameter,keys:[-1,0,1]}));
  const keys=axes[0].keys.flatMap(x=>axes[1].keys.map(y=>({at:[x,y],value:{offsets:
    Array.from({length:15},(_,i)=>[i%5*x*.3,Math.floor(i/5)*y*.4])}})));
  session.dispatch({op:'deformer.set',value:{id:'parent',kind:'warp',frame:[1,0,0,1,25,50],axes,keys,targets:[],
    grid:{bounds:[-3,-20,107,40],cols:4,rows:2}}});
  session.dispatch({op:'deformer.set',value:{id:'child',kind:'rotation',parent:'parent',targets:['sleeve'],
    axes:[{parameter:'smile',keys:[0,1]}],keys:[{at:[0],value:{}},{at:[1],value:{move:[0,-12]}}]}});
  return m;
}

export function hairWarpFixture(){
  const m=curveFixture(),s=documentSession(m);
  const value={id:'hairBox',kind:'warp',targets:['hair-fine','hair-long'],grid:{bounds:[90,25,85,50],cols:5,rows:4},
    axes:[{parameter:'wind',keys:[-1,1]}],keys:[{at:[-1],value:{}},{at:[1],value:{}}]};
  s.dispatch({op:'deformer.set',value});
  return m;
}
