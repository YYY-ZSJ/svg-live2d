import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareImport} from './interop.mjs';

// Equal endpoint angles with an excursion, asymmetric translation, non-unit
// setup scales driven before constraints and independent visual shear.
export function curveFixture(){
  const rotate=[
    {time:0,value:5,curve:[.12,47,.36,-23]},
    {time:.5,value:5,curve:[.6,100,.85,20]},
    {time:1,value:50}
  ];
  const translate=[{time:.125,x:2,y:-9,curve:[.25,33,.69,-15,.3,-47,.625,16]},{time:.875,x:30,y:4}];
  const scale=[{time:0,x:1,y:1,curve:[.3,1.38,.9,1.2,.25,.79,.7,1.37]},{time:1,x:1.167,y:.876}];
  const shear=[{time:0,x:0,y:0,curve:[.2,8,.75,-3,.4,-8,.8,7]},{time:1,x:3,y:-5}];
  return {skeleton:{spine:'4.2.22'},bones:[
    {name:'base',length:48,x:8,y:5,rotation:8,scaleX:1.37,scaleY:.73},
    {name:'tip',length:28,parent:'base',x:48,y:0},{name:'aim',parent:'base',x:72,y:5}
  ],ik:[{name:'needle',bones:['tip'],target:'aim',mix:.25}],
  animations:{swipe:{bones:{base:{rotate,translate,scale,shear}}},
    'shelf/return':{bones:{tip:{rotate:[{time:0,value:38,curve:[.18,9,.66,-14]},{time:1,value:-8}]}}}}};
}

export function curveScene(data=curveFixture()){
  const model=blankProject('曲线转台',160,120),session=documentSession(model);
  const {command,report}=prepareImport(model,'spine-4.2',JSON.parse(JSON.stringify(data)),{animation:'swipe'});
  session.dispatch(command);
  return {model,session,report};
}
