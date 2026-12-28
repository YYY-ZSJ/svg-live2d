import {poseEvaluator} from './motion-runtime.mjs';

// Factories are supplied by host code, never by the film or an imported actor.
// Playback only retains the newest waiting pose. Offline export waits after each draw.
export function canvasActor(host,model,delegate,onError){
  if(typeof delegate.draw!=='function')throw Error('角色画布需要 draw 方法');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.style.cssText='display:block;width:100%;height:100%';
  host.append(canvas);
  const evaluate=poseEvaluator(model);
  let queued,running,failure,closed=false;
  async function paint(){
    while(queued&&!closed){
      const request=queued;queued=null;
      try{
        // A synchronous renderer may reuse its canvas for the other shot in this dissolve.
        let image=delegate.draw(request);
        if(typeof image?.then==='function')image=await image;
        if(closed)break;
        const {width,height}=request;
        if(image?.width!==width||image?.height!==height)throw Error('角色画布尺寸应为 '+width+' × '+height);
        if(canvas.width!==width||canvas.height!==height){
          canvas.width=width;canvas.height=height;
        }else ctx.clearRect(0,0,width,height);
        ctx.drawImage(image,0,0);
        failure=null;
      }catch(error){
        if(closed)break;
        ctx.clearRect(0,0,canvas.width,canvas.height);
        failure=error instanceof Error?error:Error(String(error));
        onError?.(failure);
      }
    }
    running=null;
  }
  function draw(input,context){
    const pose=evaluate(input,context);
    queued={...context,input,pose};
    if(!running)running=Promise.resolve().then(paint);
    return {pose,modeling:{bones:{}}};
  }
  async function ready(){
    while(running)await running;
    if(failure)throw failure;
    return canvas;
  }
  function close(){
    if(closed)return;
    closed=true;queued=null;
    delegate.close?.();
  }
  return {canvas,draw,ready,close};
}
