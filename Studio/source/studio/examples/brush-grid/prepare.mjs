import {readFileSync,writeFileSync} from 'node:fs';
import {indexTree,svgXml} from '../../document-read.mjs';
import {sourceSpaces} from '../../binding-anchors.mjs';
import {sleeveArt,parts} from '../transfer-seams/prepare.mjs';

const m=JSON.parse(readFileSync('ink.json')),scale=1.25;
const pair=sleeveArt(m,{mirror:true,scale}),spaces=sourceSpaces(m.source.svg),idx=indexTree(pair);
const axle=2*m.view[0]+m.view[2];
const map={};
const write=(file,data)=>writeFileSync(file,data,{flag:'wx'});
const tree=['svg',pair[1]];

for(const item of m.source.svg.slice(2)){
  const [tag,a,...other]=item,id=a.id;
  const skin=m.rig.skins.find(s=>s.target===id);
  if(tag==='defs'){tree.push(item);continue;}
  if(!skin){
    tree.push(['g',{...a,transform:'translate('+axle*scale+' 0) scale('+(-scale)+' '+scale+')'},...other]);
    continue;
  }
  map[id]=parts[id]??id;
  if(Object.hasOwn(parts,id)){tree.push(idx.get(parts[id]));continue;}
  const [u,b,c,v,x,y]=spaces.get(id).local;
  if(u!==1||b||c||Math.abs(v)!==1)throw Error('本例仅使用平移或竖直反射的原图组 '+id);
  tree.push(['g',{...a,transform:'translate('+(axle-x)*scale+' '+y*scale+')'},
    ['g',{id:id+'-ink',transform:'scale('+(-scale)+' '+scale*v+')'},...other]]);
}

write('mirror.svg',svgXml(tree));
// Transfer the pieces first. The star's world constraint has to exist before
// the second pass can attach the mix keys for the free flight and catch.
const binding={from:'ink.json',parts:map,create:true,mirror:true,check:{fps:60}};
const clasp=m.rig.constraints.find(c=>c.id==='clasp');
const value={...clasp,from:'copy-wrist',bones:['copy-star'],offset:{x:clasp.offset.x*scale,y:0,angle:-clasp.offset.angle}};
write('bind.json',JSON.stringify({timeline:{duration:m.animation.duration},transfer:binding,ops:[{op:'constraint.set',value}]}));
const bones=Object.fromEntries(m.rig.bones.map(b=>[b.id,'copy-'+b.id]));
const motion={...binding,motion:'main',whole:true,play:true,bones,create:false};
write('play.json',JSON.stringify({transfer:motion}));
