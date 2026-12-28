import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {transferSource} from '../../ai-transfer-source.mjs';
import {transferSpec} from '../../ai-transfer-map.mjs';
import {sourceSpaces} from '../../binding-anchors.mjs';
import {indexTree,svgXml} from '../../document-read.mjs';

export const parts={upper:'crest',fore:'gauntlet'};

// Keep the original ink. Place the scale inside the drawing, except for
// the control case where only the upper sleeve scales in its parent space.
export function sleeveArt(model,{mirror=false,outer=false,scale=1.25,height=scale}={}){
  const {view,source:{svg}}=model,index=indexTree(svg),spaces=sourceSpaces(svg);
  const target=['svg',{xmlns:svg[1].xmlns,id:'drawing',viewBox:view.map(n=>n*scale).join(' ')}];
  for(const [id,name] of Object.entries(parts)){
    const [a,b,c,d,x,y]=spaces.get(id).local;
    if(a!==1||b||c||d!==1)throw Error('此例需要原袖的平移坐标系');
    const left=mirror?2*view[0]+view[2]-x:x;
    const parent=outer&&id==='upper';
    const transform='translate('+left*scale+' '+y*scale+')'+(parent?' scale('+scale+')':'');
    const material=parent?'scale(1)':'scale('+(mirror?-scale:scale)+' '+height+')';
    target.push(['g',{id:name,transform},['g',{id:name+'-ink',transform:material},...structuredClone(index.get(id).slice(2))]]);
  }
  return target;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,folder]=process.argv.slice(2),model=JSON.parse(readFileSync(file));
  const {template}=transferSource(model,transferSpec({parts,motion:'main',create:true}));
  mkdirSync(folder,{recursive:true});
  const write=(name,data)=>writeFileSync(join(folder,name),data,{flag:'wx'});
  write('ink.library.json',JSON.stringify(template));
  for(const [name,options] of Object.entries({east:{},west:{mirror:true},outer:{outer:true},wide:{height:1.125}}))
    write(name+'.svg',svgXml(sleeveArt(model,options)));
}
