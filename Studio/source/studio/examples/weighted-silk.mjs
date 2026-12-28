import {documentSession} from '../model.mjs';
import {blankProject} from '../project-settings.mjs';

// Only the center vertex moves. A bounding box or an edge-only mesh probe
// cannot detect the lever arm here, even if the clock is sampled densely.
export function weightedSilk(slider=false){
  const m=blankProject('风摆绣片',260,260);
  m.animation.duration=1;
  m.source.svg.push(['g',{id:'silk'},
    ['path',{d:'M8 8H252V252H8Z',fill:'#134e58'}],
    ['path',{d:'M14 14H246V246H14Z M22 22H238V238H22Z',stroke:'#f5c978','stroke-width':'2',fill:'none'}],
    ['path',{d:'M35 38Q48 163 170 100Q231 66 230 212 M60 34Q83 125 170 100Q208 89 218 193',stroke:'#e1b26f','stroke-width':'5',fill:'none'}],
    ['path',{d:'M170 77L181 91L199 100L181 110L170 129L159 110L141 100L159 91Z',stroke:'#ffe4ac','stroke-width':'2',fill:'#eba663'}],
    ['circle',{id:'gem',cx:170,cy:100,r:10,fill:'#b43945',stroke:'#ffefcd','stroke-width':'2'}]
  ]);
  m.rig.bones=[{id:'base',x:0,y:0,angle:0,length:1},{id:'handle',parent:'base',x:0,y:0,angle:0,length:2}];
  const vertices=[[0,0],[260,0],[260,260],[0,260],[170,100]];
  const mesh={vertices,triangles:[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]};
  const vertexWeights=[{base:1},{base:1},{base:1},{base:1},{base:.3,handle:.7}];
  m.rig.skins=[{id:'woven',target:'silk',mesh,vertexWeights}];
  m.animation.propertyTracks=[{kind:'bone',id:'sweep',target:'handle',channel:'angle',keys:[[0,0,'smooth'],[.5,20,'smooth'],[1,0]]}];
  if(slider){
    m.pose.clock=0;m.rig.parameters.clock={min:0,max:1,default:0};
    m.animation.tracks.clock=[[0,0,'linear'],[1,1,'linear']];
    m.rig.sliders=[{id:'dial',parameter:'clock',range:[.44,.45],clip:'flash'}];
    m.animation.clips=[{id:'flash',duration:1,tracks:{},propertyTracks:[]}];
  }
  const s=documentSession(m);
  const offset=n=>vertices.map((p,i)=>i===4?[n,0]:[0,0]);
  const [a,b]=slider?[.4771,.4774]:[.444771,.444774];
  s.dispatch({op:'property-set',clip:slider?'flash':undefined,id:'flash-tip',value:{kind:'deform',target:'woven',channel:'offsets',
    keys:[[0,offset(0),'step'],[a,offset(12),'step'],[b,offset(0)]]}});
  return s.model;
}
