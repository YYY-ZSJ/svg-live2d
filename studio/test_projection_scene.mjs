import {modelingFixture} from './test_modeling_fixture.mjs';

export function flipArm(){
  const model=modelingFixture();
  model.title='织物镜像投影测试';
  model.rig.skins[0].foldGuard={joint:{bone:'lower',span:17}};
  model.rig.skins.push({id:'body',target:'torso',weights:{axis:1}});
  model.animation.tracks.turn[1][1]=17;
  model.rig.bones.unshift({id:'axis',x:95,y:55,angle:0,length:10});
  Object.assign(model.rig.bones[1],{parent:'axis',x:-70,y:-5});
  model.animation.propertyTracks=[
    {id:'side',kind:'projection',target:'axis',channel:'scaleX',keys:[[0,1],[.75,0],[1.5,-1],[2.25,0],[3,1]]},
    {id:'tilt',kind:'projection',target:'axis',channel:'shearY',keys:[[0,0],[1.5,12],[3,0]]}
  ];
  return model;
}
