import {paintLocalOrder} from './batch-crossings.mjs';
import {bindStamps} from './batch-references.mjs';
import {bindNested} from './batch-nested.mjs';
import {paintParts} from './batch-parts.mjs';
import {surfaceEvaluator,surfaceStates} from './surface-evaluator.mjs';
import {mul} from './geometry.mjs';
import {orderChoice} from './drawing-order.mjs';
import {materialSampler,neutralColor} from './material-sampler.mjs';

export function orderLayers(rule,layers,get){
  const owner=new Map(),groups=new Map();
  for(const layer of layers){
    const id=rule.targets.find(t=>layer.groups.includes(t));
    if(id){
      owner.set(layer,id);
      if(!groups.has(id))groups.set(id,[]);
    }
  }
  const rest=[...groups.keys()];
  for(const id of rule.targets)if(!groups.has(id)){
    const node=get(id);
    if(node.localName!=='g'||node.children.length)throw Error('绘序中有无法拆分的部件 '+rule.id);
  }
  let previous=rest;
  return (pose,override)=>{
    const {requested:sequence,state}=orderChoice(rule,pose,override,rest);
    const requested=sequence.length===rest.length?sequence:sequence.filter(id=>groups.has(id));
    if(previous.some((v,i)=>requested[i]!==v)){
      // Capture current child order only on a switch. Inner rules may have moved
      // their own layers since the atlas was built.
      for(const group of groups.values())group.length=0;
      for(const layer of layers)groups.get(owner.get(layer))?.push(layer);
      const result=[];let prior=null,i=0;
      for(const layer of layers){
        const id=owner.get(layer);
        if(!id)result.push(layer);
        else if(id!==prior)result.push(...groups.get(requested[i++]));
        prior=id;
      }
      layers.splice(0,layers.length,...result);previous=requested;
    }
    return state;
  };
}

const maskIn={alphaMode:'destination-in'},maskOut={alphaMode:'destination-out'};

export function batchPose(model,atlas,screen,remote=false){
  const {plan}=atlas,layers=[...atlas.layers],orders=(model.rig.orders??[]).map(r=>orderLayers(r,layers,plan.get));
  const eyes=new Map(layers.filter(l=>l.create).map(l=>[l,l.create()]));
  const stamps=new Map(layers.filter(l=>l.stamps&&l.indices).map(l=>[l,bindStamps(l)]));
  const {states,root,evaluateFrame}=remote?surfaceStates(plan,{buffers:false}):surfaceEvaluator(model,plan,orders);
  const sample=materialSampler(model);
  const shapes=new Map(),nested=atlas.nested.map(layer=>({layer,project:bindNested(layer,states)}));
  let colors,slotTints,pose,frame;
  function prepare(budget){
    if(!frame)return;
    shapes.clear();
    for(const {layer,project} of nested){
      const shape=project();
      if(!shape)continue;
      shapes.set(layer,shape);
      const repeats=1+(layer.replays??0);
      budget.vertices+=shape.positions.length*repeats;
      budget.indices+=shape.indices.length*repeats;
    }
  }
  function apply(solved){
    const {context,physics,tipTravel,motion}=solved;
    ({pose,frame}=solved);
    if(remote)frame.orders=orders.map((order,i)=>order(pose,frame.properties.orders[model.rig.orders[i].id]));
    colors=sample(pose,context);slotTints=frame.slotTints;
    const materials=Object.fromEntries([...colors].map(([id,c])=>[id,{multiply:c.slice(0,3),add:c.slice(3,6),alpha:c[6]}]));
    const gaze={};
    for(const [layer,eye] of eyes){
      const offset=eye.update(pose);
      if(layer.gazeSurface)gaze[layer.gazeSurface]=offset;
    }
    return {pose,modeling:frame,materials,gaze,physics,landmarks:motion?.landmarks??{},rootError:motion?.rootError??0,tipTravel};
  }
  function paint(gpu,viewport,clip,index){
    if(!frame)return;
    function drawMask(regions,inverse){
      gpu.open();
      for(const layer of regions){
        if(!layer.indices)continue;
        const mesh=states.get(layer.surface),owner=states.get(layer.owner)??root;
        gpu.draw(index,layer,mul(viewport,mesh?.base??owner.matrix),mesh?.points??layer.positions,clip,neutralColor,1);
      }
      gpu.close(inverse?maskOut:maskIn,1);
    }
    const parts=gpu.open?paintParts(gpu,clip,pose,frame,viewport,states,drawMask,colors):null;
    function draw(layer,stack=layer.parts){
      const state=states.get(layer.owner)??root;
      if(!state.alpha||!layer.indices)return;
      parts?.enter(stack);
      const shape=shapes.get(layer),mesh=states.get(layer.surface);
      if(shape&&!shape.indices.length)return;
      const transform=mul(viewport,shape?.matrix??mesh?.base??state.matrix);
      const brush=layer.stamps&&states.get(layer.stamps.brush);
      const coords=brush?stamps.get(layer)(brush.matrix):shape?.positions??mesh?.points??layer.positions;
      gpu.draw(index,shape??layer,transform,coords,clip,layer.groupTint?neutralColor:colors.get(layer.target)??neutralColor,
        state.alpha*(brush?.alpha??1),eyes.get(layer),layer.groupTint?undefined:slotTints?.[layer.target]);
    }
    if(atlas.localOrder)paintLocalOrder(layers,pose,draw);
    else for(const layer of layers)draw(layer);
    parts?.finish();
  }
  if(remote)return {apply,states,prepare,paint,screen};
  return {draw:(values,context)=>apply(evaluateFrame(values,context)),prepare,paint,screen};
}
