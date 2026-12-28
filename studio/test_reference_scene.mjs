import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

const instance=(id,name,transform,opacity)=>['use',{id,href:'#'+name,transform,'fill-opacity':String(opacity)}];

export function trailScene(){
  const model=blankProject('动态笔触和嵌套引用',320,180);
  const marks=Array.from({length:11},(_,i)=>instance('dot'+i,'brush',
    'translate('+(10*i)+' '+(3*i)+') scale('+(1+i*.024)+')',.2+.07*i));
  model.source.svg.push(
    ['defs',{},
      ['g',{id:'brush',transform:'rotate(-15)'},
        ['ellipse',{id:'dab',cx:'0',cy:'0',rx:'7',ry:'24',fill:'#f05839'}]],
      ['g',{id:'trail'},...marks],
      ['clipPath',{id:'frame'},['rect',{x:'-12',y:'-8042',width:'12132',height:'8082'}]]],
    ['g',{id:'swing',transform:'translate(29 55)','clip-path':'url(#frame)'},
      instance('first','trail','translate(0 1)',1)],
    ['g',{id:'other',transform:'translate(289 54) scale(-1 1)'},
      instance('second','trail','translate(0 3)',1)],
    ['g',{id:'bottom',transform:'translate(80 132)'},
      ['use',{id:'solo',href:'#brush',x:'61',y:'4',opacity:'.75'}],
      ['rect',{id:'band',x:'57',y:'-3',width:'9',height:'13',fill:'#64dbee'}],
      instance('final','brush','translate(102 5)',.35)]);
  const turn=(target,angle)=>({id:target,target,pivot:[0,0],axes:[{parameter:'spin',keys:[0,1]}],
    keys:[{at:[0],value:{}},{at:[1],value:{angle}}]});
  model.rig.forms=[turn('brush',112),turn('swing',-14),turn('other',16)];
  model.rig.parameters.spin={min:0,max:1};model.pose.spin=0;
  model.animation={duration:2,tracks:{spin:[[0,0],[1,1],[2,0]]}};
  documentSession(model);
  return model;
}
