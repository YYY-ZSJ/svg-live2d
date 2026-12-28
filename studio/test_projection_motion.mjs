import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';

// Combine source-local strands and inertial transforms with nested projection,
// a weighted sleeve, a second camera and a hand attached to a moving bone.
export function projectionMotion(){
  const m=modelingFixture(),{rig,animation}=m;
  m.title='斜风 · 视角与惯性';
  rig.parameters.pitch={min:-30,max:30};rig.parameters.tilt={min:-15,max:15};
  m.pose.pitch=m.pose.tilt=0;
  animation.tracks.pitch=[[0,0],[.45,20],[1.5,-21],[1.8,-15],[2.8,15],[3,0]];
  animation.tracks.tilt=[[0,0],[.66,-8],[1.85,6],[3,0]];
  rig.bone={pivot:[100,60],roll:'tilt',members:['character','badge']};
  rig.projection={origin:[100,60],focal:470,yaw:'turn',pitch:'pitch'};
  rig.viewControls=[{...rig.projection,id:'detail',yaw:'tilt',pitch:'tilt',origin:[57,26]}];
  rig.surfaces=[
    {id:'arm',targets:['character'],slope:[.15,.1],center:[74,52],depth:8},
    {id:'palm',parent:'arm',targets:['hand'],slope:[.21,-.12],center:[114,52],depth:19,views:['@project','detail']},
    {id:'patch',targets:['badge'],slope:[-.1,-.08],center:[172,76],depth:-11}
  ];
  rig.strands=[{target:'torso',owner:'character',root:[-2,-18],tip:[0,34],yawGain:.45,pitchGain:-.32}];
  const s=documentSession(m);
  s.dispatch({op:'view.key',id:'tip',surface:'palm',axes:['pitch'],at:[-30],value:{move:[-3,4],angle:-4}});
  for(const [id,target,driver,options] of [
    ['fabric','torso','pitch',{anchor:'strand',kind:'bend'}],
    ['glint','ring','tilt',{root:[0,0]}],
    ['pin','red','turn',{root:[172,66]}],
    ['woven','sleeve','turn',{root:[0,0]}]
  ])s.dispatch({op:'physics-set',id,target,driver,frequency:1.5,damping:.38,initial:'cycle',gain:.62,limit:26,...options});
  s.dispatch({op:'outfit.set',value:{id:'crimson',choices:{wardrobe:'ochre'},physics:['glint','pin']}});
  return m;
}
