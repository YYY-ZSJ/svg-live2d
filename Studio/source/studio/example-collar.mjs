import {indexTree} from './document-read.mjs';
import {documentSession} from './model.mjs';
import {regularCage} from './keyforms.mjs';
import {hairTest} from './example-pendulum.mjs';

const indigo='#1c3855',pine='#1d6571',mint='#58c2ae',gold='#ffce6e',ochre='#df7144';
const group=(id,...nodes)=>['g',{id},...nodes];
const path=(d,fill)=>['path',{d,fill}];
const rim=[317,326,332,336,338,336,332,326,317].map((y,i)=>[128+18*i,y]);
const n=rim.length,edge=rim.map((_,i)=>i);
const line=points=>points.map(p=>p.join(',')).join('L');

function coat(){
  return group('coat',
    path('M31 446Q47 370 113 354L140 327H256L283 354Q354 369 369 446Q200 466 31 446',indigo),
    path('M91 446L81 376L112 360Q200 438 289 360L316 371L311 448Q199 461 91 446','#285675'),
    path('M120 362Q192 442 270 358L296 366Q217 417 198 458L166 456L181 424Q155 388 105 370Z','#16344b'),
    path('M83 393L91 446L81 446L73 398ZM318 393L308 447L318 446L328 398Z',pine),
    path('M50 410L65 390L70 402L64 417ZM351 414L346 394L329 388L332 406Z',gold),
    path('M253 425L259 405L266 424L284 431L266 436L259 447L254 436L237 431Z',mint),
    path('M259 420L264 430L259 437L254 431Z',indigo));
}

function neck(){
  return group('neck',
    path('M128 246H272L'+line(rim.toReversed())+'Z','#f9c489'),
    path('M139 274H262L243 305L242 317L231 313L224 326L212 321L198 331L185 320L173 323L160 310L151 316Z','#fff4da'),
    path('M128 259H272V299Q213 347 128 299Z','#ea904f'));
}

function stand(){
  const band=(offset,width,fill)=>{
    const top=rim.map(([x,y])=>[x,y+offset]);
    return path('M'+line(top)+'L'+line(top.toReversed().map(([x,y])=>[x,y+width]))+'Z',fill);
  };
  return group('stand',
    path('M'+line(rim)+'L270 365Q205 418 130 365Z',pine),
    band(0,4,gold),band(6,11,mint),band(22,2,'#48a8a1'),
    path('M153 342L164 348L154 353L146 343L147 332Z',indigo),
    path('M159 334L167 344L158 350L150 339Z',gold),
    path('M202 348L224 371L202 396L178 372Z',indigo),
    path('M202 353L218 371L202 389L185 371Z',gold),
    path('M202 359L213 371L202 384L192 371Z',ochre),
    path('M202 359L202 373L192 371Z','#fff1ac'));
}

function collarMesh(upper){
  const mesh=regularCage(128,246,144,150,n-1,3);
  mesh.vertices=mesh.vertices.map((_,i)=>{
    const [x,y]=rim[i%n],u=Math.floor(i/n)/3;
    return [x,upper?246+(y-246)*u:y+(398-y)*u];
  });
  return mesh;
}

export const clasp={
  id:'lapel',mode:'both',source:'neck',target:'stand',sourceEdge:edge.map(i=>i+3*n),targetEdge:edge,
  radius:41,sourceRadius:48,parameter:'fasten',strength:1,
  sourceWeights:[.8,.78,.72,.66,.6,.54,.5,.4,.3],targetWeights:[.2,.22,.28,.34,.4,.46,.5,.6,.7],
  minimums:[1,1,1,.92,.74,.52,.27,.08,0]
};

// The backing is visible through the open right end, and can be isolated to check coverage.
export function collar({starter=false}={}){
  const m=hairTest(),svg=m.source.svg,index=indexTree(svg);
  m.title='琥珀 · 立领与松扣';m.view[3]=468;svg[1].viewBox=m.view.join(' ');
  svg.splice(svg.indexOf(index.get('scarf')),1);
  const lining=group('lining',path('M122 279H278L287 360Q205 415 114 360Z','#723446'));
  svg.splice(svg.indexOf(index.get('collar')),1,coat(),lining,neck(),stand());
  const {rig}=m;
  rig.bones=[
    {id:'throat',angle:0,x:200,y:278,length:66,drivers:{
      x:[{parameter:'yaw',gain:3}],y:[{parameter:'pitch',gain:10}],angle:[{parameter:'yaw',gain:2}]}},
    {id:'chest',angle:0,x:200,y:380,length:58,drivers:{y:[{parameter:'pitch',gain:-2}]}}];
  rig.skins=[{id:'neck',target:'neck',mesh:collarMesh(true),weights:{throat:1}},
    {id:'stand',target:'stand',mesh:collarMesh(false),weights:{chest:1}}];
  rig.forms.push({id:'collar-bend',target:'stand',axes:[{parameter:'pitch',keys:[-1,0,1]}],keys:[-1,1].map(t=>({
    at:[t],value:{offsets:rig.skins[1].mesh.vertices.map(([x],i)=>[0,t*(200-x)/24*(1-Math.floor(i/n)/3)])}
  }))});
  m.animation.tracks.yaw=[[0,0],[.8,.8],[1.6,0],[2.6,-.8],[3.6,0],[4,0]];
  m.animation.tracks.pitch=[[0,0],[.75,1],[1.1,1],[1.6,0],[2.5,-1],[2.9,-1],[3.6,0],[4,0]];
  m.animation.layers=[];m.history={entries:[],cursor:0};m.revision=0;
  const s=documentSession(m);
  s.dispatch({op:'batch',commands:[
    {op:'param.set',id:'fasten',value:{min:0,max:1,default:1,label:'立领贴合'}},
    {op:'driver.set',source:'pitch',target:'fasten',keys:[[-1,0],[-.45,.55],[0,1],[1,1]]}
  ]});
  if(!starter)s.dispatch({op:'seam.set',value:structuredClone(clasp)});
  return m;
}
