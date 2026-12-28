import {documentSession} from './model.mjs';
import {regularCage} from './keyforms.mjs';
import {blankProject} from './project-settings.mjs';

const navy='#14294a',lake='#14778b',jade='#50d7cc',gold='#ffd07b',cream='#fff3c9',red='#f56c47';
const path=(d,fill)=>['path',{d,fill}];
const line=(d,stroke,w=2)=>['path',{d,fill:'none',stroke,'stroke-width':String(w),'stroke-linecap':'round'}];
const dot=(cx,cy,r,fill)=>['circle',{cx:String(cx),cy:String(cy),r:String(r),fill}];

function koi(){
  return ['g',{id:'fish',transform:'translate(49 27) rotate(-7 86 57)'},
    path('M56 46Q72 13 119 32L93 51Z',red),
    path('M124 62Q150 39 173 46L156 62L173 83Q141 83 124 67Z',gold),
    path('M129 64Q147 53 160 52L151 63L160 75Q141 71 129 64Z',red),
    path('M11 51Q45 8 99 42Q120 57 137 63Q87 95 39 77Q15 68 11 51Z',cream),
    path('M15 47Q49 14 87 36Q66 52 47 38Q43 69 15 47Z',red),
    path('M78 56Q94 38 108 52L134 64Q93 87 78 56Z',red),
    line('M56 40Q69 56 50 66','#d87547',2.5),
    line('M17 59Q1 63 3 75M16 54Q2 49 2 39',cream),
    dot(34,47,8,navy),dot(32,45,3,cream),
    ['g',{id:'fin',transform:'translate(61 54)'},
      path('M0 5Q18 -3 44 26L25 25L15 35Q-1 25 0 5Z','#c6403b'),
      path('M2 5Q26 9 37 23L23 20L16 29Q4 23 2 5Z',gold),
      line('M5 9L20 21M12 10L30 19',red,1.5)],
    ['g',{id:'pearl'},dot(76,44,4,cream),dot(73,43,1.7,gold)]];
}

function flag(){
  return ['g',{id:'cloth',transform:'translate(48 38)'},
    path('M0 4H276L239 82L276 161H0Z',navy),
    path('M6 10H265L230 82L265 155H6Z',gold),
    path('M12 15H255L223 82L255 150H12Z',lake),
    path('M12 15H255L226 75Q118 43 12 88Z','#13546d'),
    dot(104,77,48,'#2498a1'),dot(104,77,40,'#167585'),
    line('M30 52Q73 5 121 32M36 68Q65 30 93 36M143 127Q187 124 208 89',jade,2.5),
    path('M12 128Q43 88 67 117Q41 109 36 132Q73 106 112 126T204 116Q223 113 238 135L245 150H12Z','#1eadb1'),
    line('M26 139Q59 116 97 136T188 133Q215 120 233 139',cream),
    dot(197,36,4,gold),dot(210,45,2,cream),dot(33,108,3,gold),koi(),
    path('M4 8H18V156H4Z',red),
    ...[29,84,139].flatMap(y=>[dot(10,y,5,navy),dot(10,y,2.7,gold)])];
}

function weave(m,target,parameter,mesh,bend){
  const keys=[-1,1].map(v=>({at:[v],value:{offsets:mesh.vertices.map(([x,y])=>bend(x,y).map(d=>d*v))}}));
  m.rig.parameters[parameter]={min:-1,max:1};m.pose[parameter]=0;
  m.rig.skins.push({id:target+'-cage',target,mesh});
  m.rig.forms.push({id:target+'-curve',target,axes:[{parameter,keys:[-1,1]}],keys});
}

export function banner(){
  const m=blankProject('踏浪 · 游鲤旗',360,240);
  m.source.svg.push(['g',{id:'mast'},
    path('M36 24H48V227Q42 234 36 227Z',navy),path('M39 31H42V224H39Z','#c77545'),
    dot(42,22,12,navy),dot(42,22,9,gold),dot(39,19,3,cream),
    ...[66,121,176].map(y=>line('M33 '+y+'h27',gold,5)),flag()]);
  m.rig.skins=[];m.rig.forms=[];m.animation.duration=3;
  weave(m,'cloth','wind',regularCage(-4,-9,288,184,4,2),(x,y)=>{
    const s=Math.max(0,x)/284;
    return [s*(y-83)/16,s*24*Math.sin(x/47)];
  });
  weave(m,'fish','cast',regularCage(-11,10,198,91,3,2),(x,y)=>[2*Math.cos(y/20),9*Math.sin((x-45)/32)]);
  weave(m,'fin','flick',regularCage(-3,-5,51,45),(x,y)=>[(y+5)*.23,5*Math.cos(x/15)]);
  m.rig.forms.push({id:'shine',target:'pearl',axes:[{parameter:'flick',keys:[-1,1]}],
    keys:[{at:[-1],value:{move:[-6,1],opacity:.35}},{at:[1],value:{move:[6,-1]}}]});
  m.animation.tracks={wind:[[0,0],[.375,1],[1.125,-1],[1.875,1],[2.625,-1],[3,0]],
    cast:[[0,0],[.625,-1],[1.375,1],[2.125,-1],[2.875,1],[3,0]],
    flick:[[0,0],[.25,1],[.75,-1],[1.25,1],[1.75,-1],[2.25,1],[2.75,-1],[3,0]]};
  documentSession(m);
  return m;
}
