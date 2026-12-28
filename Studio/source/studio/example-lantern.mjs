import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {vowelCommands} from './example-fox.mjs';
import {group,oval,patch,line,gold,brooch,lanternFace,lanternDefs,earring} from './lantern-face.mjs';
import {lanternHair,backLocks} from './lantern-hair.mjs';
import {pendulumPreset} from './pendulum-presets.mjs';

function coat(){
  return group('collar',
    patch('M33 532Q52 450 126 428Q191 398 196 375L284 375Q299 414 354 428Q433 448 447 532Z','url(#cloth)',{stroke:'#191f35','stroke-width':'3'}),
    patch('M120 431L181 413L176 380L211 366H269L304 380L299 412L359 431L310 437L240 509L173 438Z','#0c263b'),
    patch('M202 298L201 394Q197 413 163 423Q207 475 240 482Q287 463 317 423Q282 410 279 394L278 298Z','url(#ivory)'),
    patch('M202 298H278V387Q252 410 236 410Q213 406 201 394Z','#dd8b72'),
    patch('M189 401Q238 426 292 401L309 419L276 471L240 497L204 464L172 421Z','#192b43'),
    patch('M172 381Q188 434 240 461Q288 437 308 381L331 409L315 438L267 486L240 512L211 481L159 439L149 409Z','url(#silk)',{stroke:'#563842','stroke-width':'2'}),
    patch('M48 532Q76 441 154 421C158 460 209 489 232 532ZM249 532Q300 492 327 420Q408 444 432 532Z','#24475e'),
    patch('M139 425L160 414Q190 473 244 497Q293 469 320 414L344 425Q313 492 262 532H215Q164 480 139 425Z','#152a47'),
    line('M151 421Q179 475 220 506M329 421Q303 475 260 507','#f4b763',4),
    line('M125 455Q84 474 69 509M355 455Q398 474 411 509','#609299',2.5),
    line('M142 444L92 469M337 444L382 466','#f0a55f',3.4),
    ...brooch(),
    oval(116,501,7,7,gold),oval(364,501,7,7,gold));
}

function expressionRig(m){
  const list=m.rig.forms=[];
  function add(target,parameter,pivot,values){
    const keys=values.map(([t,value])=>({at:[t],value}));
    list.push({id:target+'-'+parameter,target,axes:[{parameter,keys:values.map(v=>v[0])}],pivot,keys});
  }
  for(const [side,sign] of [['L',1],['R',-1]]){
    add('pupil'+side,'gaze',[0,0],[[-1,{move:[-7*sign,0]}],[1,{move:[7*sign,0]}]]);
    add('brow'+side,'joy',[0,0],[[0,{}],[1,{move:[0,-5],angle:-4}]]);
    add('open'+side,'joy',[0,2],[[0,{}],[1,{scale:[1,.79]}]]);
    add('open'+side,'blink',[0,1],[[0,{}],[.66,{scale:[1,.25]}],[1,{scale:[1,.02],visible:false}]]);
    add('lid'+side,'blink',[0,1],[[0,{visible:false}],[.66,{visible:false}],[1,{}]]);
    add('chain'+side,'chime',[0,25],[[-90,{angle:-60*sign}],[90,{angle:60*sign}]]);
    add('sideHair'+side,'sway',[8,0],[[-90,{angle:-14*sign}],[90,{angle:14*sign}]]);
  }
  const hinge=[240,329];
  add('vowel','open',hinge,[[0,{scale:[1,.04],opacity:0}],[.14,{scale:[1,.18]}],[1,{}]]);
  add('vowel','wide',hinge,[[0,{}],[1,{scale:[1.42,1]}]]);
  add('vowel','round',hinge,[[0,{}],[1,{scale:[.48,1.61]}]]);
  add('vowel','closed',hinge,[[0,{}],[1,{visible:false}]]);
  add('lipline','open',hinge,[[0,{}],[.14,{opacity:0}],[1,{opacity:0}]]);
  add('lipline','joy',hinge,[[0,{}],[1,{scale:[1.19,1.5],move:[0,-2]}]]);
  m.rig.blendGroups=[{id:'lowerLip',members:[{form:'lipline-open',suppress:['closed']}]}];
  m.rig.pendulums=[pendulumPreset(m,{preset:'earring',parameter:'yaw',outputs:['sway','chime']})];
}

export function lanternBase(title){
  const m=blankProject(title,480,548);
  m.source.svg.push(lanternDefs(),backLocks(),coat(),earring('L',105,1),earring('R',375,-1),
    lanternFace(),...lanternHair());
  for(const name of ['yaw','pitch','gaze','blink','joy','open','wide','round','closed','sway','chime']){
    const degrees=['sway','chime'].includes(name);
    m.rig.parameters[name]={min:degrees?-90:['yaw','pitch','gaze'].includes(name)?-1:0,max:degrees?90:1,default:0};
    m.pose[name]=0;
  }
  expressionRig(m);
  return m;
}

export function lantern(wav){
  const m=lanternBase('星岚 · 九格转头与口形');
  m.animation={duration:4,loop:true,tracks:{
    yaw:[[0,0],[.68,.96],[1.26,.65],[2.2,-1],[2.76,-.8],[3.35,.3],[4,0]],
    pitch:[[0,0],[.8,-.65],[1.6,.68],[2.4,-.5],[3.21,.65],[4,0]],
    gaze:[[0,0],[.3,.65],[1.26,0],[1.65,-.7],[2.41,.32],[3,.5],[4,0]],
    blink:[[0,0],[.82,0],[.9,1],[1.02,0],[2.78,0],[2.86,1],[2.99,0],[4,0]],
    joy:[[0,0],[.55,.8],[1.48,.4],[2.46,.8],[3.55,1],[4,0]]}};
  documentSession(m).dispatch({op:'batch',commands:vowelCommands(wav)});
  return m;
}
