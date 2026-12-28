import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

export function entryShot({stationary=false}={}){
  const m=blankProject('夜灯进场',128,80);
  const square=(id,x,y,fill)=>['rect',{id,x:String(x),y:String(y),width:'16',height:'16',fill}];
  m.source.svg.push(['g',{id:'lantern',opacity:'.8'},
    square('frame',-36,16,'#f0cfb9'),square('paper',-20,16,'#ff9836')],
    ['g',{id:'signal'},square('ink',64,44,'black'),square('glass',80,44,'white')]);
  m.rig.slots=[{id:'lamp',choices:{on:'signal'},active:'on',tint:{darkR:.1}}];
  m.rig.parameters={enter:{min:0,max:1}};
  m.pose.enter=0;
  m.rig.forms=[{id:'lift',target:'lantern',axes:[{parameter:'enter',keys:[0,1]}],
    keys:[{at:[1],value:{move:[64,0],opacity:.5}}]}];
  m.animation.duration=1;
  m.animation.tracks={enter:[[0,0],[.5,stationary?0:1],[1,0]]};
  m.animation.propertyTracks=[
    {kind:'tint',target:'lamp',id:'glow',channel:'darkR',keys:[[0,.1],[.5,.8],[1,.1]]},
    {kind:'tint',target:'lamp',id:'flash',channel:'lightB',keys:[[0,1],[.5,.4],[1,1]]},
    {kind:'tint',target:'lamp',id:'fade',channel:'alpha',keys:[[0,1],[.5,.75],[1,1]]}];
  m.animation.materials=[{id:'warm',target:'paper',keys:[{at:0},{at:.5,multiply:[.5,.5,.6],alpha:.6},{at:1}]}];
  if(stationary){
    m.animation.propertyTracks.pop();
    delete m.animation.materials;
  }
  documentSession(m);
  return m;
}
