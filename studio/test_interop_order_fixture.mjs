import assert from 'node:assert/strict';
import {meshFixture} from './test_interop_mesh_fixture.mjs';
import {prepareImport} from './interop.mjs';
import {documentSession} from './model.mjs';
import {propertySampler} from './property-sampler.mjs';
import {orderChoice} from './drawing-order.mjs';

// A moving guard, two alternative sleeve meshes, brass tabs and a clip end marker.
export function sleeveFixture(){
  const {model,data,options}=meshFixture();
  model.source.svg.push(['circle',{id:'tab',cx:'66',cy:'62',r:'6',fill:'#d89939'}],
    ['circle',{id:'gem',cx:'74',cy:'70',r:'5',fill:'#339572'}]);
  const slot=(name,attachment=name)=>({name,bone:'base',attachment});
  data.slots=[slot('cut','blade'),...data.slots,slot('tab'),slot('end','pin'),slot('gem')];
  Object.assign(data.skins[0].attachments,{
    cut:{blade:{type:'clipping',end:'end',vertexCount:4,vertices:[8,15,63,15,63,-15,8,-15]}},
    tab:{tab:{width:12,height:12,x:16,y:8}},gem:{gem:{width:10,height:10,x:24}},
    end:{pin:{type:'point',x:48,y:4}}
  });
  data.animations.swing.events=[{time:.375,name:'hit',int:7},{time:.375,name:'hit',int:8}];
  data.animations.sweep={drawOrder:[
    {offsets:[{slot:'tab',offset:2},{slot:'gem',offset:-2}]},
    {time:.25,offsets:[{slot:'sleeve',offset:3},{slot:'gem',offset:-3}]},
    {time:.5},{time:.75,offsets:[{slot:'cut',offset:1}]},{time:1}
  ]};
  data.animations.shade={drawOrder:[{offsets:[{slot:'end',offset:-2}]},{time:.5}]};
  delete data.animations.ripple.attachments.special;
  return {model,data,options};
}

export function openSleeve(input,animation='take'){
  const {model,data,options}=sleeveFixture(),session=documentSession(model);
  const plan=prepareImport(model,'spine-4.2',input??data,{...options,animation});
  assert.deepEqual(plan.report.losses,[]);
  session.dispatch(plan.command);
  return {model,session};
}

export function orderScene({reverse=false,shading=false,deform=true}={}){
  const {model,session}=openSleeve(null,'swing');
  const place=(id,settings)=>({op:'motion-layer',id,clip:'SpineClip.'+id,...settings});
  session.dispatch({op:'batch',commands:[
    {op:'motion-settings',duration:2,loop:false},
    place('sweep',{loop:true,rate:reverse?-1:1,offset:reverse?1:0,fadeIn:.25}),
    ...shading?[place('shade',{start:.75,end:1.25,fadeIn:.125,fadeOut:.125})]:[],
    ...deform?[place('ripple',{mode:'add',weight:.6,rate:1.25,loop:true,fadeIn:.125,fadeOut:.25})]:[]
  ]});
  return {model,session};
}

export function sampleOrder(model){
  const [rule]=model.rig.orders,sample=propertySampler(model);
  const owners=new Map(model.rig.slots.flatMap(s=>Object.values(s.choices).map(id=>[id,s.id])));
  return t=>{
    const {requested}=orderChoice(rule,{},sample(t).orders[rule.id],rule.targets);
    return [...new Set(requested.map(id=>owners.get(id)))];
  };
}
