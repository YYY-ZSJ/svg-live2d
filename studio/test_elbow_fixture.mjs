import {regularCage} from './keyforms.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';
import {documentSession} from './model.mjs';
import {brushCommands} from './weight-stroke.mjs';

export function elbowFixture(arc=true){
  const model=modelingFixture(),{rig}=model,character=model.source.svg.find(x=>x[1]?.id==='character');
  const sleeve=character.find(x=>x[1]?.id==='sleeve');
  const [band,stitches]=sleeve.splice(3,2);
  const extras=['lining','trim'];
  character.splice(character.indexOf(sleeve)+1,0,...[band,stitches].map((path,i)=>
    ['g',{id:extras[i],'clip-path':'url(#cut)'},path]));
  model.title='极限屈肘 · 三片织物';
  rig.parameters.bend={min:-120,max:120};rig.constraints[0].min=-120;rig.constraints[0].max=120;
  model.animation.tracks={turn:[[0,0],[1,-28],[2,26],[3,0]],bend:[[0,0],[1,120],[2,-120],[3,0]],smile:[[0,0],[1,1],[3,0]]};
  const cols=10,rows=4,mesh=regularCage(-3,-20,107,40,cols,rows);
  const ids=column=>mesh.vertices.flatMap((p,i)=>i%(cols+1)===column?[i]:[]);
  const vertexWeights=mesh.vertices.map(([x])=>{
    const k=Math.max(0,Math.min(1,(x-36)/28));return {upper:1-k,lower:k};
  });
  rig.skins.shift();rig.forms.shift();
  for(const [i,target] of ['sleeve',...extras].entries()){
    const id=i?target:'woven';
    rig.skins.push({id,target,mesh:structuredClone(mesh),vertexWeights:structuredClone(vertexWeights),
      foldGuard:{minRatio:.04,...arc?{joint:{bone:'lower',span:42}}:{},pins:[...ids(0),...ids(cols)]}});
    rig.forms.push({id:'bulge-'+id,target,axes:[{parameter:'smile',keys:[0,1]}],
      keys:[{at:[1],value:{offsets:mesh.vertices.map(([x,y])=>[0,Math.exp(-((x-48)**2)/320)*y*.14])}}]});
  }
  const session=documentSession(model);
  session.dispatch({op:'batch',commands:['woven',...extras].map(id=>({op:'skin.lock',id,bone:'upper',locked:true,vertices:ids(0)}))});
  session.dispatch(brushCommands(model,{op:'skin.brush',id:'woven',bone:'lower',mode:'smooth',radius:26,path:[[50,-20],[50,20]],
    strength:.15,weight:.5},extras));
  return model;
}

export function anchoredElbow(){
  const model=elbowFixture();
  documentSession(model).dispatch({op:'batch',commands:[
    {op:'skeleton.set',value:{id:'shade',x:49,y:48,angle:0,length:6}},
    ...['woven','lining','trim'].map(id=>({op:'skin.lock',id,bone:'shade',locked:true,vertices:[22]}))
  ]});
  return model;
}
