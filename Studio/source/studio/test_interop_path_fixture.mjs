import fs from 'node:fs';

export const fixture=()=>JSON.parse(fs.readFileSync(new URL('./test_interop_path.json',import.meta.url)));

export function weightedPath(data){
  const part=data.skins[0].attachments.rail.r;
  const rows=[];
  for(let i=0;i<part.vertices.length;i+=2){
    const x=part.vertices[i],y=part.vertices[i+1];
    rows.push(2,1,x,y,.75,2,x-65,y-5,.25);
  }
  part.vertices=rows;
  const key=data.animations.slide.attachments.default.rail.r.deform[1];
  Object.assign(key,{offset:8,vertices:[-2,15,3,6,-1,20,-2,12]});
  data.bones[1].scaleX=-1.4;
  data.bones[3].scaleX=1.23;
  data.bones[4].scaleY=.53;
  data.path[0].rotation=0;
  return data;
}

function* timingModes(rotateMode,spacingMode){
  for(const positionMode of ['percent','fixed']){
    for(const closed of [false,true])for(const constantSpeed of [false,true]){
      const data=fixture();
      Object.assign(data.path[0],{rotateMode,spacingMode,positionMode});
      Object.assign(data.skins[0].attachments.rail.r,{closed,constantSpeed});
      const keys=data.animations.slide.path.chain;
      if(positionMode==='fixed')keys.position[1].value=13;
      if(spacingMode==='fixed'||spacingMode==='length')
        for(const k of keys.spacing)k.value*=spacingMode==='fixed'?100:10;
      yield data;
      yield weightedPath(structuredClone(data));
    }
  }
}

export function* pathCases(){
  for(const rotate of ['tangent','chain','chainScale'])
    for(const spacing of ['percent','proportional','length','fixed'])yield* timingModes(rotate,spacing);
}
