import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {alphaModes,colorModes} from './part-blend.mjs';

export function parts({mode='normal',alphaMode='over',alpha=.6}={}){
  const m=blankProject('分区混合 · 交叠与遮罩',120,80);
  m.source.svg.push(
    ['defs',{},['mask',{id:'hole',maskUnits:'userSpaceOnUse',x:'0',y:'0',width:'120',height:'80'},
      ['rect',{width:'120',height:'80',fill:'white'}],['circle',{cx:'62',cy:'24',r:'9',fill:'black'}]]],
    ['rect',{id:'base',x:'7',y:'10',width:'81',height:'60',fill:'#428ace',opacity:'.42'}],
    ['g',{id:'locks',mask:'url(#hole)'},
      ['rect',{id:'lockL',x:'32',y:'5',width:'40',height:'70',fill:'#c26932','fill-opacity':'.5'}],
      ['rect',{id:'lockR',x:'53',y:'5',width:'56',height:'70',fill:'#c26932',opacity:'.5'}]]);
  m.rig.parameters={strength:{min:0,max:1,default:1}};m.pose.strength=1;
  m.rig.composites=[{id:'hair',target:'locks',mode,alphaMode,alpha,parameter:'strength'}];
  m.animation.tracks.strength=[[0,1,'linear'],[1,0,'linear'],[2,1]];
  documentSession(m);
  return m;
}

export const modes=Object.keys(colorModes),alphas=Object.keys(alphaModes);
