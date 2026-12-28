import {indexTree} from './document-read.mjs';
import {rad,unit} from './geometry.mjs';
import {lanternBase} from './example-lantern.mjs';
import {group} from './lantern-face.mjs';
import {mantle,crown,profile,nape,knot,neck,lapel} from './lantern-turn-art.mjs';
import {lanternPose} from './lantern-turn-pose.mjs';
import {newTurn,turnPlan} from './turn-forms.mjs';

function artwork(m){
  const svg=m.source.svg,tree=indexTree(svg),get=id=>tree.get(id);
  const fringe=get('fringe').filter(n=>n!==get('star-clasp'));
  const face=group('face',get('jaw'),profile('L'),profile('R'),get('skinWash'),
    ...['eyeL','eyeR','browL','browR','nose','mouth','hairline'].map(get));
  const sides=['earL','earR','sideHairL','sideHairR'].map(get);
  const head=group('head',crown(),sides[0],sides[1],face,nape(),sides[2],sides[3],fringe,get('star-clasp'),knot());
  svg.splice(3,svg.length-3,get('backHair'),group('shoulders',mantle(),neck(),lapel()),head);
  const targets=head.slice(2).map(node=>node[1].id);
  const front=ear=>targets.filter(id=>id!==ear).toSpliced(targets.indexOf('nape'),0,ear);
  m.rig.orders=[{id:'ear-depth',parent:'head',parameter:'turn',targets,stops:[
    {at:12,targets:front('earL')},{at:156,targets},{at:204,targets:front('earR')},{at:348,targets}
  ]}];
}

export function turn(){
  const m=lanternBase('星岚 · 回眸一周');
  m.rig.parameters.turn=newTurn();m.pose.turn=0;
  artwork(m);lanternPose(m.rig);
  const bow=turnPlan(m,'knot','turn',{ancestors:['head'],center:[240,262],localToRoot:unit},
    {reference:180,depth:133,extent:85,edge:.12,fade:6});
  m.rig.forms.push(bow.value);
  const keys=Array.from({length:25},(_,i)=>[i*15,i===24?0:Math.sin(rad(i*15))]);
  m.rig.parameterDrivers=[{source:'turn',target:'yaw',keys}];
  const duration=8;
  m.rig.pendulums[0].warmup=duration*2;
  m.animation={duration,loop:true,tracks:{
    turn:[[0,0,'linear'],[duration,360]],
    gaze:[[0,0],[.65,.68],[1.6,-.18],[3,0],[5.6,0],[6.24,.48],[7.1,-.36],[duration,0]],
    blink:[[0,0],[.85,0],[.95,1],[1.09,0],[6.56,0],[6.68,1],[6.83,0],[duration,0]],
    joy:[[0,.4],[.62,1],[1.7,.2],[6,.2],[7.2,.9],[duration,.4]],
    open:[[0,0],[.36,0],[.64,.31],[.83,0],[6.89,0],[7.2,.19],[7.55,0],[duration,0]]}};
  return m;
}
