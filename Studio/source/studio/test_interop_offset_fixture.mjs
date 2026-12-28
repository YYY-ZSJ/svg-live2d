import {meshFixture} from './test_interop_mesh_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';

// A two-bone strip with its ten perimeter points in Spine hull order.
export function offsetFixture(){
  const result=meshFixture(),{data}=result;
  const mesh=data.skins[0].attachments.sleeve.band;
  const uv=[[0,0],[0,1],[.25,1],[.5,1],[.75,1],[1,1],[1,0],[.75,0],[.5,0],[.25,0]];
  mesh.hull=uv.length;mesh.uvs=uv.flat();mesh.triangles=[];
  mesh.vertices=uv.flatMap(([u,v])=>{
    const x=80*u,y=20-40*v,w=.25+.5*u;
    return [2,0,x,y,1-w,1,x-40,y,w];
  });
  for(let i=0;i<4;i++){
    const a=i?10-i:0,b=9-i;
    mesh.triangles.push(a,i+1,i+2,i+2,b,a);
  }
  for(const name of ['swing','ripple']){
    const keys=data.animations[name].attachments.default.sleeve.band.deform;
    keys[1].offset=12;
    keys[1].vertices=[4,0,0,-4, 0,-1,0,-2];
  }
  return result;
}

export function importedOffsets(){
  const {model,data,options}=offsetFixture(),session=documentSession(model);
  session.dispatch(prepareImport(model,'spine-4.2',data,{...options,animation:'swing'}).command);
  return {model,data,session};
}
