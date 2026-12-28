import {blankProject} from './project-settings.mjs';
import {topologyId} from './deform-track.mjs';

const ink='#132f44',blue='#116979',jade='#4ce1c6',ivory='#ffefc9',amber='#ffb543';
const path=(d,fill,stroke=ink,width=1.6)=>['path',{d,fill,stroke,'stroke-width':String(width),'stroke-linejoin':'round','stroke-linecap':'round'}];
const dot=(x,y,r,fill)=>['circle',{cx:String(x),cy:String(y),r:String(r),fill}];

function head(){
  return ['g',{id:'dragon'},
    path('M69 81Q92 45 121 51Q111 57 102 68L119 66L98 82L121 86L91 101L66 98Z',blue),
    path('M60 75Q73 52 72 36L82 46Q95 43 99 32Q101 54 73 68Z',amber),
    path('M80 95Q110 111 107 135Q102 127 96 127L95 134Q77 128 67 108Z',jade),
    path('M77 102Q93 112 96 121','none',blue,2),
    path('M26 89Q34 80 40 80C51 53 97 50 103 85Q110 114 74 121Q44 126 29 111Q19 108 20 98Z',blue),
    path('M36 86Q40 67 64 66Q91 66 87 93Q74 89 69 103Q41 111 26 98Z',jade,'none'),
    path('M75 77C86 64 101 61 111 59Q105 82 81 89Q72 90 75 77Z',amber),
    path('M81 81L104 65L95 77Z',ivory,'none'),
    path('M22 93Q42 85 52 98Q65 108 86 98Q74 123 45 118Q20 116 22 93Z',ivory),
    path('M26 105Q40 114 57 101','none'),
    path('M17 96Q16 87 28 86Q42 85 39 95Q33 102 24 102Q18 102 17 96Z',ink),
    dot(23,91,2.6,'#60b7a8'),dot(57,84,12.8,ink),dot(57,84,11,ivory),dot(54,85,8,ink),
    dot(50,81,3.1,'white'),dot(57,89,1.7,jade),
    path('M40 75Q48 60 69 69L63 63Q73 65 77 75Q57 68 40 75Z',amber),
    path('M38 97C9 99 5 128 25 132Q35 133 40 124','none',amber,2.2),
    path('M49 110C45 143 65 149 74 137Q78 129 70 129','none',amber,2.3),
    dot(76,94,2,amber),dot(82,91,1.7,amber),dot(84,95,1.4,amber)];
}

function plate(i,x,y){
  const k=(1-i*.074).toFixed(3);
  const tip=path('M20 0C42 -19 44 -40 68 -43Q61 -35 61 -21L73 -26Q68 -5 46 3Q63 8 68 21Q38 30 20 0Z',jade);
  return ['g',{id:'plate'+i,transform:'translate('+x+' '+y+') scale(1 '+k+')'},
    ...(i===7?[tip,path('M28 0L55 -25L46 -6L60 -11L42 5L53 15Z',amber)]:[]),
    path('M4 -11Q13 -29 27 -35L24 -24L33 -26L26 -11Z',i%2?jade:amber),
    path('M-10 -12Q-5 -23 11 -19L27 -11L34 0L26 12L6 20Q-14 19 -10 -12Z',blue),
    path('M-6 9Q13 15 32 0L27 12L7 20Q-3 20 -6 9Z',ivory),
    path('M1 -13L14 -11L24 -2L9 -6Z',jade,'none'),
    path('M18 -14L28 -8L31 0L25 10L16 14L23 1Z',amber),
    dot(10,3,4,ink),dot(10,3,2.3,amber),dot(9,2,1,ivory)];
}

export function riverDragon(){
  const x=90,y=94,length=26;
  const m=blankProject('沧鳞 · 八节游尾',390,192),bones=[],skins=[],ids=[];
  for(let i=0;i<8;i++){
    const id='fin'+i,px=x+i*length;
    ids.push(id);bones.push({id,x:px,y,angle:0,length});
    skins.push({id,target:'plate'+i,weights:{[id]:1}});
    m.source.svg.splice(2,0,plate(i,px,y));
  }
  m.source.svg.push(head());
  bones.push({id:'head',x,y,length:30,angle:0},{id:'wake',x:x+length*8,y,length:25,angle:0});
  skins.push({id:'face',target:'dragon',weights:{head:1}});
  const vertices=[[x,y],[128,77],[149,126],[194,94],[239,62],[268,95],[298,94]];
  const weights=vertices.map((_,i)=>({head:Math.min(1,(6-i)/4),wake:Math.max(0,(i-2)/4)}));
  const guide={vertices,weights,curve:'cubic'},target='swim';
  const follow={id:target,type:'path',bones:ids,spacingMode:'percent',spacing:12.5,fitLast:true,rotate:'chainScale',guide};
  Object.assign(m.rig,{bones,skins,constraints:[follow],attachments:[{kind:'point',id:'tail',bone:'fin7',point:[length,0]}]});
  const bone=(id,which,channel,values)=>({kind:'bone',id,target:which,channel,keys:values.map((v,i)=>[i,v,'smooth'])});
  const offsets=[[-17,-20,0,20,13],[6,-16,-26,-36,-8],[17,20,0,-20,-13],[-6,16,26,36,8]];
  const key=i=>[[0,0],...offsets[i%4].map(n=>[0,n]),[0,0]];
  m.animation.propertyTracks=[bone('bob','head','y',[94,85,94,103,94]),bone('nod','head','angle',[0,6,0,-6,0]),
    bone('width','wake','x',[298,266,303,282,298]),bone('sweep','wake','y',[80,119,108,69,80]),
    {kind:'path',id:'wave',channel:'offsets',target,topology:topologyId({target,mesh:guide}),
      keys:Array.from({length:5},(_,i)=>[i,key(i),'smooth'])}];
  return m;
}
