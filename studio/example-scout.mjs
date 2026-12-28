import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

const ink='#172742',gold='#ffc65e';
const path=(d,fill,extra={})=>['path',{d,fill,...extra}];
const group=(id,...nodes)=>['g',{id},...nodes];
const eye=x=>['rect',{x:String(x),y:'101',width:'8',height:'19',rx:'4',fill:'#fff1bc'}];
const bone=(id,x,y,length,parent)=>({id,x,y,angle:0,length,...parent&&{parent}});
const angle=(target,keys)=>({id:target,kind:'bone',target,channel:'angle',keys});
const cycle=(...v)=>v.map((x,i)=>[.2*i,x,'smooth']);

export function scout(){
  const m=blankProject('金羽巡卫 · 林间疾行',360,300),svg=m.source.svg;
  svg.push(['defs',{},
    ['linearGradient',{id:'steel',x2:'0',y2:'1'},
      ['stop',{offset:'0','stop-color':'#fffcde'}],['stop',{offset:'.6','stop-color':'#bddce0'}],['stop',{offset:'1','stop-color':'#6098b4'}]],
    ['clipPath',{id:'window'},path('M129 91Q146 87 207 89L200 119Q176 139 139 118Z','white')]],
    ['ellipse',{id:'shadow',cx:'153',cy:'253',rx:'83',ry:'9',fill:'#132837',opacity:'.22'}],
    group('capeShort',path('M131 137Q93 144 78 131Q89 154 128 162Z','#db5935')),
    group('capeRoot',path('M146 138Q120 154 86 144L84 178L141 168Z','#bf3b3e')),
    group('capeMid',path('M96 144Q69 142 53 129L51 164Q75 179 96 178Z','#dc5142')),
    group('capeTail',path('M65 136Q34 130 17 106L22 136L6 143Q34 167 66 171Z','#f16e49'),
      path('M46 131L41 160L47 162L52 133Z',gold)),
    group('rearBoot',path('M121 184L146 184L138 235L159 242Q165 251 146 252L115 250Z',ink),
      path('M117 212L142 214L141 222L116 220Z','#437c8d')),
    group('frontBoot',path('M147 181L177 181L175 232Q207 239 196 250L149 251Z',ink),
      path('M147 205L180 210L177 230L151 226Z','url(#steel)'),path('M146 203L181 206L180 212L146 209Z',gold)),
    group('body',path('M124 129Q109 142 103 179L90 190Q135 218 184 199L190 176L169 135Z',ink),
      path('M124 137L169 140L186 176L145 191L108 174Z','#237980'),
      path('M122 137L168 139L181 162L155 181L125 161Z','url(#steel)'),
      path('M110 171L183 185L181 194L106 181Z','#8a4c30'),
      path('M125 121Q146 143 180 126L188 147Q149 158 107 138Z','#ed6041'),
      path('M161 133L173 144L163 155L151 144Z',gold)),
    group('helmet',path('M142 62Q104 14 44 49Q68 46 81 61Q101 82 141 79Z','#ef6c44'),
      path('M121 52Q94 30 62 44Q103 45 132 71Z',gold),
      path('M101 109Q85 79 121 56Q169 25 198 66Q214 86 205 116Q165 160 112 123Z',ink),
      path('M98 98Q92 59 143 49Q194 38 208 89L141 96L118 121L101 114Z','url(#steel)'),
      path('M105 84Q114 55 151 54L122 65Z','#fffce7'),
      ['g',{'clip-path':'url(#window)'},path('M119 84H212V131H119Z',ink),eye(158),eye(187)],
      path('M122 86L216 79L212 91L138 98L128 115L116 111Z',gold),
      ['circle',{cx:'118',cy:'99',r:'15',fill:ink}],['circle',{cx:'118',cy:'99',r:'10',fill:gold}],
      path('M109 99L118 91L126 99L118 108Z','#e27c3d')),
    group('sword',path('M166 147L219 138L228 157L174 172Z',ink),
      path('M162 138Q184 130 197 148L192 166L165 169L151 153Z','url(#steel)'),
      path('M204 142L247 142V151H204Z','#944930'),
      path('M237 137L312 137L346 146L312 156L237 156Z',ink),
      path('M238 140L313 140L340 146L313 153L238 153Z','url(#steel)'),
      path('M242 145L338 146L305 148H242Z','white'),
      path('M229 127L242 135L242 159L229 168L233 147Z',gold),
      ['circle',{cx:'216',cy:'148',r:'12',fill:ink}],['circle',{cx:'216',cy:'146',r:'9',fill:'#508da4'}]));
  m.rig.bones=[bone('hip',147,182,35),bone('rear',-16,6,58,'hip'),bone('front',15,6,58,'hip'),
    bone('torso',-7,-39,38,'hip'),bone('arm',30,5,170,'torso'),
    bone('cloth1',-7,0,42,'torso'),bone('cloth2',-40,8,36,'cloth1'),bone('cloth3',-36,0,32,'cloth2')];
  const bindings={rearBoot:'rear',frontBoot:'front',body:'torso',helmet:'torso',sword:'arm',capeShort:'torso',capeRoot:'cloth1',capeMid:'cloth2',capeTail:'cloth3'};
  m.rig.skins=Object.entries(bindings).map(([target,id])=>({id:target,target,weights:{[id]:1}}));
  m.rig.slots=[{id:'mantle',active:'short',choices:{short:'capeShort',long:'capeRoot'}},
    ...['capeMid','capeTail'].map(id=>({id,active:'hide',choices:{hide:id+'Off',show:id}}))];
  for(const id of ['capeMidOff','capeTailOff'])svg.push(group(id));
  const cloth=['cloth1','cloth2','cloth3'];
  for(const id of ['stride',...cloth]){
    m.rig.parameters[id]={min:-25,max:25,default:0};m.pose[id]=0;
  }
  const segments=cloth.map((output,i)=>({output,frequency:3.4-i*.45,damping:.65,initial:'cycle'}));
  m.rig.pendulums=[{id:'wind',input:'stride',segments}];
  for(const id of cloth)m.rig.bones.find(b=>b.id===id).drivers={angle:[{parameter:id,gain:1}]};
  m.rig.outfits=[{id:'crimson',pendulums:['wind'],choices:{mantle:'long',capeMid:'show',capeTail:'show'},bones:['cloth1','cloth2','cloth3']}];
  m.rig.attachments=[{id:'blade',kind:'point',bone:'arm',point:[171,-2]},
    {id:'helmet',kind:'bounds',bone:'torso',points:[[-39,-80],[52,-86],[65,-24],[-35,-20]]}];
  m.animation={duration:.8,loop:true,tracks:{stride:cycle(-7,3,7,-3,-7)},propertyTracks:[
    {id:'bounce',kind:'bone',target:'hip',channel:'y',keys:cycle(182,175,182,175,182)},
    ...Object.entries({rear:[32,0,-31,0,32],front:[-31,0,32,0,-31],arm:[-12,-25,-8,-25,-12]}).map(([id,keys])=>angle(id,cycle(...keys)))],
    clips:[{id:'slash',label:'挥剑',duration:.64,tracks:{},propertyTracks:[
      angle('arm',[[0,-12],[.18,-49,[.3,0,.7,1.25]],[.37,28],[.64,-12]]),
      angle('torso',[[0,0],[.16,-12],[.34,9],[.64,0]])],events:[{id:'hit',time:.31,name:'hit',payload:{point:'blade'}}]},
    {id:'hurt',label:'受击',duration:.46,tracks:{},propertyTracks:[angle('torso',[[0,0],[.08,-23],[.46,0]]),
      angle('arm',[[0,-12],[.08,-41],[.46,-12]])],
      materials:[{id:'flash',target:'helmet',keys:[{at:0},{at:.07,add:[.86,.32,.1]},{at:.31}]}]}]};
  documentSession(m);
  return m;
}
