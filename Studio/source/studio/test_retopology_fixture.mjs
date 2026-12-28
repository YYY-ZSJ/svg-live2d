import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';

export function migrationFixture(){
  const m=modelingFixture(),w=m.rig.skins[0],s=documentSession(m);
  const offsets=f=>w.mesh.vertices.map(([x,y])=>[f*x/4,f*y/2]);
  s.dispatch({op:'motion-clip',id:'fold',duration:1});
  for(const clip of ['fold',undefined])s.dispatch({op:'property-set',clip,id:'bend-fabric',value:{
    target:w.id,kind:'deform',channel:'offsets',keys:[[0,offsets(0)],[1,offsets(1)]]}});
  s.dispatch({op:'skin.lock',id:w.id,bone:'upper',vertices:[0,5,10],locked:true});
  s.dispatch({op:'skin.set',value:{...m.rig.skins[0],foldGuard:{pins:[1,5]}}});
  return m;
}
