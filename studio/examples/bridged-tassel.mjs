import {readFileSync} from 'node:fs';
import {restBoneFrames} from '../skeleton.mjs';

// The round weight is on the second axis of the final bone. A check of the
// horizontal tip alone misses its largest displacement.
export function tassel(){
  const m=JSON.parse(readFileSync(new URL('./ai-latch.svgrig.json',import.meta.url)));
  const {bones,constraints,skins}=m.rig,svg=m.source.svg;
  Object.assign(bones.find(b=>b.id==='end'),{scaleX:-.74,scaleY:1.65,shear:-17});
  bones.push({id:'tag',parent:'end',x:31,y:0,angle:12,length:93});
  constraints.push({...constraints.find(c=>c.id==='drag.end'),id:'drag.tag',bone:'tag',
    forceX:167,space:'parent',damping:.35});
  const {world}=restBoneFrames(bones),matrix=id=>'matrix('+world.get(id).join(' ')+')';
  const [fringe]=svg.splice(svg.findIndex(row=>row[1]?.id==='silk-end'),1);
  fringe[1].transform=matrix('end');
  const navy='#233958',teal='#43ab9d',ivory='#fff2d5',gold='#e7a741';
  const tail=['g',{id:'tassel',transform:matrix('tag')},
    ['path',{id:'tassel-edge',d:'M-5 0Q-2 13 -9 26L-5 64 0 76 5 64 9 26Q2 13 5 0Z',fill:navy}],
    ['path',{id:'tassel-silk',d:'M-2 4Q-2 18 -6 26L-3 60 0 69 3 60 6 26Q2 18 2 4Z',fill:'#d95b43'}],
    ['path',{id:'tassel-trim',d:'M-5 26L0 19 5 26 0 36Z M0 43L1 53 0 59 -1 53Z',fill:ivory}],
    ['path',{id:'tassel-cord',d:'M0 72V93',stroke:navy,'stroke-width':'2'}],
    ['circle',{id:'tassel-knot',r:'5',fill:navy}],['circle',{id:'tassel-pin',r:'2.8',fill:gold}],
    ['circle',{id:'tassel-tip',cy:'93',r:'6',fill:navy}],
    ['circle',{id:'tassel-stone',cy:'93',r:'4.1',fill:teal}],
    ['circle',{id:'tassel-glint',cx:'-1',cy:'92',r:'1.5',fill:ivory}]];
  svg.splice(svg.findIndex(row=>row[1]?.id==='silk-root'),0,fringe,tail);
  skins.push({id:'skin-tag',target:'tassel',weights:{tag:1}});
  m.title='绶带扣 · 反折长穗';
  m.view=[0,0,325,225];svg[1].viewBox=m.view.join(' ');
  Object.assign(svg.find(row=>row[1]?.id==='paper')[1],{width:325,height:225});
  return m;
}
