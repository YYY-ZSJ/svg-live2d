import {anchoredElbow} from './test_elbow_fixture.mjs';
import {indexTree} from './document-read.mjs';

const patch=(d,fill)=>['path',{d,fill}];
const rivet=(cx,cy,r,fill)=>['circle',{cx:String(cx),cy:String(cy),r:String(r),fill}];

export function elbowLesson(){
  const m=anchoredElbow(),svg=m.source.svg,byId=indexTree(svg);
  m.view=[0,0,146,104];svg[1].viewBox=m.view.join(' ');
  svg.splice(svg.indexOf(byId.get('paper')),1);
  svg.splice(svg.indexOf(byId.get('badge')),1);delete m.rig.orders;
  m.title='织金袖 · 三层屈肘';
  const ink='#192f45',jade='#35b8ae',gold='#ffc555',cream='#fff1cf';
  const shirt=byId.get('torso');
  shirt[1].d='M-20 41L-18 -8Q-16 -26 -3 -26Q11 -25 15 -12L13 37Q-1 43 -20 41Z';
  shirt[1].fill=ink;
  const body=byId.get('character');
  body.splice(body.indexOf(shirt)+1,0,
    patch('M-18 32Q-6 36 13 29L13 34Q-3 40 -18 36Z',jade),
    patch('M-18 13L-7 23L4 11L4 16L-7 28L-18 18Z',gold));
  body.push(['g',{id:'shoulder'},rivet(-2,0,15,ink),rivet(-2,0,12,gold),rivet(-2,0,10,'#116474'),
    patch('M-2 -8L0 -2L6 0L0 2L-2 8L-4 2L-10 0L-4 -2Z',cream)]);
  const hand=byId.get('hand'),palm=byId.get('palm');
  palm[1].fill=ink;byId.get('ring')[1].d='M2 -7Q7 -7 7 0';
  m.rig.forms.find(f=>f.id==='glint').keys[0].value.move=[.7,-.4];
  hand.push(rivet(0,0,5.9,jade),rivet(0,0,3.8,'#115269'),rivet(0,0,2.4,cream));
  byId.get('cuffs').push(rivet(78.4,-4,1.55,cream),rivet(79.5,4,1.55,cream));
  m.animation.tracks.wardrobe=[[0,0],[1.5,1],[3,0]];
  m.history={cursor:0,entries:[]};m.revision=0;
  return m;
}
