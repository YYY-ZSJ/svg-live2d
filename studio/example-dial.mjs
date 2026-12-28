import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {scout} from './example-scout.mjs';

const navy='#172742',teal='#246d78',mint='#74efce',gold='#ffc65e',ivory='#fff5ca';
const path=(d,fill)=>['path',{d,fill}];
const part=(id,...shapes)=>['g',{id},...shapes];
const disk=(x,y,r,fill)=>['circle',{cx:String(x),cy:String(y),r:String(r),fill}];
const stroke=(d,stroke,width)=>['path',{d,fill:'none',stroke,'stroke-width':String(width),'stroke-linecap':'round'}];

function clock(){
  const ticks=Array.from({length:24},(_,i)=>{
    const d=i%3?4:9;
    return ['g',{transform:'rotate('+15*i+' 388 116)'},stroke('M388 48v'+d,i%3?'#a97648':ivory,i%3?1.6:3)];
  });
  const brass=part('clocktower',
    path('M268 256V125L289 109L300 81Q327 25 388 23Q466 31 476 111V255Z',navy),
    path('M278 238V132L318 97L452 103L465 130V238Z',teal),
    path('M284 234V134L327 105H451V234Z','#134756'),
    path('M258 254V239H276L285 226H465L477 239H490V254Z',navy),
    path('M266 245H475L482 249H266Z','#476675'),
    path('M286 226H461L467 233H288Z','#bc7247'),
    path('M289 226H461L433 229H289Z',gold),
    path('M298 111L307 68L346 31L388 13L436 32L470 70L482 116L441 193L388 216L327 199Z',navy),
    disk(388,116,87,'#a05a3c'),disk(388,112,86,gold),disk(388,112,81,'#bd6a35'),
    disk(388,116,79,navy),disk(388,116,74,'#0d475d'),disk(388,116,56,'#112e47'),
    ...ticks,stroke('M320 85Q342 39 389 42',ivory,3),
    path('M388 11L402 33L388 48L374 33Z',navy),path('M388 20L396 32L388 40L380 32Z',gold),
    path('M388 20V40L380 32Z',ivory),path('M438 59L444 68L456 69L446 74L443 86L439 75L429 71L437 68Z',ivory));
  const moon=part('moonDial',
    path('M385 76Q414 84 415 111Q415 150 375 151Q357 146 352 127Q373 142 392 125Q413 102 385 76Z',gold),
    path('M352 127Q371 142 392 125Q405 112 401 95Q415 120 394 136Q369 149 352 127Z',ivory),
    path('M386 64L392 114L404 139L388 132L372 139L383 114Z',mint),
    path('M386 64L388 132L372 139L383 114Z','#269f9b'),
    path('M365 84L368 94L377 97L368 100L365 110L363 100L353 97L363 94Z',ivory),
    disk(388,116,10,navy),disk(388,116,6,ivory));
  return [brass,moon];
}

function mechanism(){
  const marks=Array.from({length:11},(_,i)=>stroke('M'+(232+10*i)+' 176v'+(i%5?3:7),i%5?'#648e96':gold,2));
  return [part('railCase',path('M222 143L337 143L348 154V176L339 191H224L216 181V155Z',navy),
    path('M222 152L228 146H335L341 152Z',gold),stroke('M232 162H332',teal,12),stroke('M232 159H332',mint,3),...marks),
    part('knob',stroke('M232 143V179','#b45d2e',14),stroke('M232 142V178',gold,10),
      disk(232,160,17,navy),disk(232,160,14,gold),disk(232,160,10,mint),disk(229,157,4,ivory))];
}

function gauntlet(){
  return [part('upperSleeve',path('M158 139L177 128L242 136L245 162L175 168L159 159Z',navy),
    path('M180 136L235 139L236 158L184 161Z',teal),
    path('M158 136Q175 122 199 135L209 152L195 168L164 163L153 150Z','url(#steel)'),
    path('M194 134L201 135L211 152L198 167L191 168L203 151Z',gold),disk(171,146,6,navy),disk(171,145,4,gold)),
    part('foreSleeve',path('M239 134L285 131L308 138L307 160L239 162Z',navy),
      path('M248 136L281 131L291 150L280 164L249 158Z','url(#steel)'),
      path('M269 134L279 132L289 150L280 164L271 161L279 150Z','#ea5938'),
      disk(240,148,16,navy),disk(240,148,11,gold),disk(240,148,7,'#ae5a38'),disk(237,145,3,ivory),
      disk(312,148,15,navy),disk(312,146,10,'#427785'),path('M304 145L312 138L320 145L312 153Z',gold))];
}

export const dialRule={id:'phase',type:'copy',from:'lever',bone:'dial',space:'local',mappings:[
  {from:'x',to:'angle',input:[0,100],output:[0,180]},
  {from:'x',to:'scaleX',input:[0,100],output:[1,1.5],mix:.5}
]};

// Positions in the artwork are bind coordinates. Only the arm and dial are re-rigged.
export function dial({starter=false,unkeyed=false}={}){
  const m=scout(),{rig,source:{svg}}=m,sword=indexTree(svg).get('sword');
  m.title='金羽巡卫 · 潮汐钟楼';m.view=[0,0,510,278];svg[1].viewBox=m.view.join(' ');
  svg.splice(svg.indexOf(sword),1,...clock(),...mechanism(),...gauntlet());
  rig.bones.find(b=>b.id==='arm').length=70;
  rig.bones.push({id:'wrist',parent:'arm',x:70,y:0,angle:0,length:72},
    {id:'rail',x:232,y:160,angle:0,length:100},{id:'lever',parent:'rail',x:0,y:0,angle:0,length:16},
    {id:'tower',x:388,y:116,angle:0,length:86},{id:'dial',parent:'tower',x:0,y:0,angle:0,length:54});
  rig.skins=rig.skins.filter(s=>s.id!=='sword');
  for(const [target,bone] of Object.entries({knob:'lever',moonDial:'dial',upperSleeve:'arm',foreSleeve:'wrist'}))
    rig.skins.push({id:target,target,weights:{[bone]:1}});
  rig.attachments[0]={id:'palm',kind:'point',bone:'wrist',point:[72,0]};
  rig.constraints=[{id:'touch',type:'ik',bones:['arm','wrist'],targetBone:'lever',target:[0,0],
    mix:0,bend:-1,stretch:true,preserveVolume:true}];
  if(!starter)rig.constraints.unshift(structuredClone(dialRule));
  const track=(target,keys,channel='angle',kind='bone')=>({id:target,kind,target,channel,keys});
  const rows=[track('arm',[[0,64,'smooth'],[.5,68],[3.5,68,'smooth'],[4,64]]),track('wrist',[[0,-73]]),
    track('lever',[[0,0],[1,0,'smooth'],[2,100,'smooth'],[2.25,100,'smooth'],[3.25,0],[4,0]],'x')];
  if(!unkeyed)rows.push(track('touch',[[0,0],[.5,0,'smooth'],[.75,1],[3.25,1,'smooth'],[3.5,0]],'mix','constraint'));
  m.animation={duration:4,loop:true,tracks:{stride:[[0,0],[1,6],[2,-6],[3,5],[4,0]]},propertyTracks:rows,
    materials:[{id:'glow',target:'moonDial',keys:[{at:0},{at:1.3},{at:2,add:[.23,.22,.38]},{at:2.25,add:[.23,.22,.38]},{at:3}]}]};
  documentSession(m);
  return m;
}
