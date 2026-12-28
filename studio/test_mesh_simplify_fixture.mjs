import {planEdits} from './ai-edit.mjs';
import {regularCage} from './keyforms.mjs';
import {documentSession} from './model.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {migrationFixture} from './test_retopology_fixture.mjs';

export function woven(){
  const s=documentSession(migrationFixture());
  s.dispatch(planEdits(s,{mesh:{id:'woven',grid:[7,5]}}).command);
  return s;
}

export function standby(){
  const s=woven(),value=structuredClone(s.model.animation.clips[0].propertyTracks[0].keys[1][1]);
  value[16][0]+=2;
  s.dispatch({op:'property-key',clip:'fold',id:'bend-fabric',time:1,value});
  return s;
}

export function guarded(pins=[]){
  const model=modelingFixture(),skin=model.rig.skins[0];
  delete skin.vertexWeights;
  skin.mesh=regularCage(0,0,10,10,1,1);
  skin.foldGuard={minRatio:.4,pins};
  model.rig.forms[0].keys[0].value.offsets=[[0,0],[0,0],[0,0],[0,-7]];
  const s=documentSession(model);
  for(const triangle of [0,3])s.dispatch({op:'skin.topology',id:'woven',action:'splitFace',triangle,weights:[.25,.35,.4]});
  return s;
}
