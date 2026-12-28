import fs from 'node:fs';

export function curvedRibbon(){
  const read=k=>JSON.parse(fs.readFileSync(new URL('./examples/ai-ribbon.'+k+'.json',import.meta.url)));
  const m=read('svgrig');
  m.source.svg.push(['path',{id:'guide',d:'M15 20 C50 37 110 10 176 22',fill:'none'}]);
  m.rig.constraints=[{id:'follow',type:'path',path:'guide',bones:['carrier'],positionMode:'percent'}];
  m.animation.propertyTracks=[{id:'path-position',kind:'constraint',target:'follow',channel:'position',keys:[[0,35],[.4,60],[1.15,45],[1.5,35]]}];
  return {model:m,request:read('rig')};
}
