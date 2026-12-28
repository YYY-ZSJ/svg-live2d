import {createInstance} from './web-runtime.mjs';

// Phaser owns the frame clock and camera. The DOM object keeps vector filters and masks intact.
export function addActor(scene,model,{x,y,width,height,onEvent}){
  const host=document.createElement('div');
  host.style.cssText='width:'+width+'px;height:'+height+'px;pointer-events:none';
  const object=scene.add.dom(x,y,host);
  object.pointerEvents='none'; // Phaser reapplies this property to the DOM node on every render.
  let actor;
  try{actor=createInstance(model,{host,onEvent});}
  catch(error){object.destroy();throw error;}
  const tick=(_,dt)=>{if(object.active)actor.update(dt/1000);};
  scene.events.on('update',tick);
  object.once('destroy',()=>{
    scene.events.off('update',tick);
    actor.dispose();
  });
  return {object,actor};
}
