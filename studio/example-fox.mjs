import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

const dark='#472841',ivory='#fff6de',coral='#f36a49';
const group=(id,...nodes)=>['g',{id},...nodes];
const path=(d,fill,attrs={})=>['path',{d,fill,...attrs}];
const ellipse=(x,y,w,h,fill,attrs={})=>['ellipse',{cx:String(x),cy:String(y),rx:String(w),ry:String(h),fill,...attrs}];
const line=(d,width=4)=>path(d,'none',{stroke:dark,'stroke-width':String(width),'stroke-linecap':'round'});
const form=(id,target,parameter,pivot,low,high,min=0,max=1)=>({id,target,pivot,axes:[{parameter,keys:[min,max]}],keys:[{at:[min],value:low},{at:[max],value:high}]});

function portrait(){
  const eyes=[-1,1].map((side,i)=>{
    const x=200+side*61;
    return group('side'+i,
      ellipse(x+side*21,228,23,9,'#f6a080'),
      group('eye'+i,ellipse(x,194,24,31,dark),ellipse(x,195,20,26,'#fffefa'),
        group('iris'+i,ellipse(x,194,16,24,'#1c5661'),ellipse(x,205,13,11,'#509e99'),
          ellipse(x,191,11,19,dark),ellipse(x-6,182,6,7,'white'),ellipse(x+6,204,3,3,'white'))),
      group('lid'+i,line('M'+(x-20)+' 196q20 13 40 0',6)),
      group('brow'+i,line('M'+(x-15)+' 153q17 -12 32 0',5)));
  });
  return [
    ['defs',{},['linearGradient',{id:'fur',x1:'0',y1:'0',x2:'0',y2:'1'},
      ['stop',{offset:'0','stop-color':'#ffa444'}],['stop',{offset:'1','stop-color':'#df5345'}]]],
    group('collar',path('M112 369Q119 272 201 276Q286 273 294 369Z','#194560'),
      path('M129 335Q200 363 274 328L284 360Q193 384 123 357Z','#256377')),
    group('head',
      path('M88 153Q54 113 73 32Q131 44 158 109L237 107Q282 33 331 31Q344 113 310 161Z',dark),
      path('M93 134Q70 93 82 46Q128 63 146 114ZM249 106Q279 57 321 47Q327 101 306 146Z',coral),
      path('M58 201Q65 100 169 81L148 57Q177 57 202 75L216 51L224 82Q335 106 343 203L370 217L339 234L351 246Q311 308 200 316Q87 309 47 245L60 235L30 217Z','url(#fur)'),
      path('M45 218Q92 201 152 224Q198 248 247 224Q305 202 355 218L329 234L341 245Q298 303 200 309Q94 302 58 245L71 235Z',ivory),
      group('features',...eyes,
        path('M186 224Q200 218 214 224Q216 231 200 238Q184 231 186 224Z',dark),
        group('mouth',ellipse(200,259,17,19,dark),ellipse(200,267,12,8,'#ec8994')),
        group('smile',line('M177 251Q191 259 200 248Q211 259 223 251',3))),
      group('tuft',path('M154 99Q172 106 175 122L185 110L201 134L215 110L225 121Q235 106 251 98Q207 76 154 99Z','#ffd27b')),
      group('lock1',path('M315 140Q337 167 324 202L306 198L309 160Z','#863b44'),
        group('lock2',path('M305 189L325 188L332 241L312 243Z','#a34641'),
          group('lock3',path('M312 231L332 230Q345 274 330 295Q307 270 312 231Z','#673552'),
            ellipse(323,240,14,6,'#ffcb5b'),ellipse(330,285,7,7,'#ffdb6a'))))),
    group('scarf',path('M114 281Q204 331 280 275L293 304Q207 364 101 309Z','#287f85'),
      path('M111 291Q196 337 286 291L288 299Q205 350 108 300Z','#56b5a2'),
      path('M202 304L219 320L202 340L184 320Z','#ffca59'),ellipse(202,321,7,8,'#e07838'))];
}

export function vowelCues(){
  return ['A','I','U','M'].flatMap((shape,i)=>[
    {time:i+.12,shape:'sil'},{time:i+.2,shape},{time:i+.31,shape:i===3?'A':shape},{time:i+.5,shape:'sil'}]);
}

export function vowelCommands(wav,{cues=vowelCues(),uri='vowels.wav'}={}){
  const id='speech',commands=[];
  if(wav)commands.push({op:'resource-set',uri,mime:'audio/wav',data:wav.toString('base64')},{op:'lip-sync',id,parameter:'open',uri});
  return [...commands,{op:'viseme-bake',id,cues,duration:4},{op:'motion-layer',id:'voice',clip:id}];
}

export function fox(wav,speech){
  const m=blankProject('琥珀 · 说话与转头',400,390);
  m.source.svg.push(...portrait());
  for(const name of ['yaw','pitch','blink','gaze','joy','open','wide','round','closed','hair1','hair2','hair3']){
    const bipolar=['yaw','pitch','gaze'].includes(name),hair=name.startsWith('hair');
    m.rig.parameters[name]={min:hair?-24:bipolar?-1:0,max:hair?24:1,default:0};
    m.pose[name]=0;
  }
  m.rig.forms=[['head',9,6],['features',21,13],['tuft',14,9]].map(([target,dx,dy])=>({
    id:target+'XY',target,pivot:[200,200],axes:['yaw','pitch'].map(parameter=>({parameter,keys:[-1,0,1]})),
    keys:[[0,0],[-1,0],[1,0],[0,-1],[0,1]].map(([x,y])=>({at:[x,y],value:{move:[dx*x,dy*y],angle:target==='head'?4*x:0}}))
  }));
  m.rig.blendGroups=[];
  for(const [i,x] of [139,261].entries()){
    const center=[x,194],blink='blink'+i,joy='joy'+i;
    m.rig.forms.push(form(blink,'eye'+i,'blink',center,{scale:[1,.03],visible:false},{scale:[1,.03],visible:false}),
      form(joy,'eye'+i,'joy',center,{scale:[1,.68]},{scale:[1,.68]}),
      form('lid'+i,'lid'+i,'blink',center,{visible:false},{visible:true}),
      form('iris'+i,'iris'+i,'gaze',center,{move:[-4,0]},{move:[4,0]},-1),
      form('brow'+i,'brow'+i,'joy',center,{},{move:[0,-8]}));
    m.rig.blendGroups.push({id:'eye'+i,limit:1,members:[{form:blink,parameter:'blink',priority:2},{form:joy,parameter:'joy',suppress:['blink']}]});
  }
  // Narrow vowels are fully voiced. Fade the resting lip line only as the mouth starts opening.
  const opening=(id,target,closed,parted,open)=>({id,target,pivot:[200,251],axes:[{parameter:'open',keys:[0,.14,1]}],
    keys:[{at:[0],value:closed},{at:[.14],value:parted},{at:[1],value:open}]});
  m.rig.forms.push(opening('opening','mouth',{scale:[1,.03],opacity:0},{scale:[1,.16]},{scale:[1,1]}),
    form('width','mouth','wide',[200,251],{},{scale:[1.6,1]}),
    form('rounded','mouth','round',[200,251],{},{scale:[.48,1.55]}),
    form('seal','mouth','closed',[200,251],{},{visible:false}),
    opening('lips','smile',{},{opacity:0},{opacity:0}),
    form('happy','smile','joy',[200,250],{},{scale:[1.22,1.2]}));
  m.rig.blendGroups.push({id:'restingLips',members:[{form:'lips',suppress:['closed']}]});
  const segments=[1,2,3].map((i,j)=>{
    const output='hair'+i;
    m.rig.forms.push(form('lock'+i,'lock'+i,output,[[317,153],[316,193],[322,235]][j],{angle:-12},{angle:12},-24,24));
    return {output,frequency:3.5-j*.5,damping:.64,gain:i===1?13:1};
  });
  m.rig.pendulums=[{id:'locks',input:'yaw',segments}];
  m.animation={duration:4,loop:true,tracks:{
    yaw:[[0,0],[.7,1],[1.25,.5],[2.25,-1],[3.5,.4],[4,0]],
    pitch:[[0,0],[1,-1],[2,1],[3,-.8],[4,0]],
    blink:[[0,0],[.65,0],[.76,1],[.88,0],[2.65,0],[2.75,1],[2.86,0],[4,0]],
    joy:[[0,0],[.7,1],[1.9,.4],[3,1],[4,0]]}};
  const s=documentSession(m),commands=[{op:'form.corners',ids:['headXY','featuresXY','tuftXY']},...vowelCommands(wav,speech)];
  commands.push({op:'motion-clip',id:'listen',label:'听声转头',duration:2,tracks:{
    gaze:[[0,0],[.18,-1],[1.8,-.85],[2,-.9]],yaw:[[0,.1],[.42,-.83],[.84,-.61],[2,-.68]],
    pitch:[[0,0],[.5,.6],[1.4,.13],[2,.35]],blink:[[0,0],[.12,0],[.21,1],[.32,0]],
    joy:[[0,.26],[1.3,.06],[1.95,.52]],closed:[[0,1]]}},
  {op:'motion-clip',id:'nod',label:'微笑点头',duration:2,tracks:{
    gaze:[[0,-.9],[1.3,-1],[2,-.5]],yaw:[[0,-.68],[1,-.52],[2,-.45]],
    pitch:[[0,.35],[.56,.58],[.81,-.82],[1.13,.6],[2,.21]],
    blink:[[0,0],[.47,0],[.64,1],[.85,1],[1.02,0]],joy:[[0,.52],[.9,1],[2,.8]],closed:[[0,1]]}});
  s.dispatch({op:'batch',commands});
  return m;
}
