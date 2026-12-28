import {canvasScreen} from './canvas-screen.mjs';
import {loadModel} from './web-runtime.mjs';
import {openAtlas} from './atlas-reader.mjs';
import {actorFrame,createBatch,modelFit} from './batch-stage.mjs';

// Keep the padding out of the Phaser frame. Neighbouring actors never share
// the edge texels of the dynamic texture, even under camera zoom.
function sheetLayout([,,w,h],{capacity=1,width=Math.ceil(w),height=Math.ceil(h)}){
  if(![capacity,width,height].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('角色容量和帧尺寸应为正整数');
  const pad=2,dx=width+pad*2,dy=height+pad*2;
  const cols=Math.min(capacity,Math.ceil(Math.sqrt(capacity*dy/dx))),rows=Math.ceil(capacity/cols);
  const sw=cols*dx,sh=rows*dy;
  if(sw>8192||sh>8192)throw Error('角色画布超过 8192 像素，请降低帧尺寸或拆分');
  return {width:sw,height:sh,frames:Array.from({length:capacity},(_,i)=>{
    const x=i%cols*dx+pad,y=Math.floor(i/cols)*dy+pad;
    return {x,y,width,height,rect:[x/sw,y/sh,width/sw,height/sh]};
  })};
}

function screenMatrix(Phaser,object,camera,model,fit){
  const {canvas}=object.scene.game;
  const parent=object.parentContainer?.getWorldTransformMatrix();
  const {calc:m}=Phaser.GameObjects.GetCalcMatrix(object,camera,parent);
  const {width:w,height:h,flipX,flipY,displayOriginX,displayOriginY}=object;
  const {viewport}=actorFrame([0,0,1,1],w,h,model.view,fit);
  return canvasScreen(canvas)
    .multiply(new DOMMatrix([m.a,m.b,m.c,m.d,m.e,m.f]))
    .translate((flipX?w:0)-displayOriginX,(flipY?h:0)-displayOriginY).scale(flipX?-1:1,flipY?-1:1)
    .multiply(new DOMMatrix(viewport));
}

function mountPool(Phaser,scene,host,batch,model,frames,{key,autoUpdate=true}){
  const fit=modelFit(model),actors=new Map(),available=frames.map((_,i)=>i).reverse();
  batch.render();
  const texture=scene.textures.addImage(key,batch.canvas);
  if(!texture)throw Error('场景纹理 ID 已被占用 '+key);
  frames.forEach(({x,y,width,height},i)=>texture.add(String(i),0,x,y,width,height));
  let destroyed=false;
  const alive=()=>{if(destroyed)throw Error('角色池已释放');};
  function add({x=0,y=0,width,height,camera=scene.cameras.main,onEvent}={}){
    alive();
    if(!available.length)throw Error('场景角色数已达到容量 '+frames.length);
    const i=available.pop(),f=frames[i],object=scene.add.image(x,y,key,String(i));
    object.setDisplaySize(width??f.width,height??f.height);
    let actor;
    try{
      actor=batch.add({rect:f.rect,onEvent,screenMatrix:()=>screenMatrix(Phaser,object,camera,model,fit)});
    }catch(error){object.destroy();available.push(i);throw error;}
    actors.set(object,actor);
    object.once('destroy',()=>{actors.delete(object);available.push(i);actor.dispose();});
    return {object,actor};
  }
  function update(dt){
    alive();
    for(const [object,actor] of [...actors])if(object.active)actor.update(dt);
    if(destroyed)return;
    const stats=batch.render();
    if(!stats.contextLost)texture.source[0].update();
    return stats;
  }
  const tick=(_,ms)=>update(ms/1000);
  function dispose(){
    if(destroyed)return;
    destroyed=true;
    scene.events.off('update',tick).off('shutdown',dispose).off('destroy',dispose);
    for(const object of [...actors.keys()])object.destroy();
    scene.textures.remove(key);batch.dispose();host.remove();
  }
  if(autoUpdate)scene.events.on('update',tick);
  scene.events.once('shutdown',dispose).once('destroy',dispose);
  return {add,update,dispose,model,key,get stats(){return batch.stats;},get count(){return actors.size;}};
}

async function readAsset(scene,asset){
  if(typeof asset==='string'){
    const bytes=scene.cache.binary.get(asset);
    if(!bytes)throw Error('加载器没有该图集 '+asset);
    asset=new Blob([bytes]);
  }
  if(asset instanceof Blob){
    const atlas=await openAtlas(asset);
    const model=loadModel(await (await atlas.read('model.json')).text());
    return {model,atlas};
  }
  return asset;
}

// Factory accepts the host's Phaser namespace; the SDK itself has no engine dependency.
export function studioPlugin(Phaser){
  return class StudioPlugin extends Phaser.Plugins.ScenePlugin{
    async open(asset,options={}){
      const scene=this.scene,host=document.createElement('div');
      let cancelled=false,batch;
      const cancel=()=>{cancelled=true;};
      scene.events.once('shutdown',cancel).once('destroy',cancel);
      try{
        const {model,atlas}=await readAsset(scene,asset),layout=sheetLayout(model.view,options);
        const key=options.key??'studio-'+Phaser.Utils.String.UUID();
        if(scene.textures.exists(key))throw Error('场景纹理 ID 已被占用 '+key);
        host.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none';
        host.style.width=layout.width+'px';host.style.height=layout.height+'px';
        document.body.append(host);
        const {scale=Math.max(layout.frames[0].width/model.view[2],layout.frames[0].height/model.view[3]),sampling,atlasSize}=options;
        batch=await createBatch(model,{host,atlas,pixelRatio:1,scale,sampling,atlasSize});
        if(cancelled)throw Error('加载期间场景已关闭');
        return mountPool(Phaser,scene,host,batch,model,layout.frames,{...options,key});
      }catch(error){batch?.dispose();host.remove();throw error;}
      finally{scene.events.off('shutdown',cancel).off('destroy',cancel);}
    }
  };
}
