// Evaluated inside the source player's local page. No source files leave the browser.
async function exposureProof({report,view,width,saved,reference,seam}){
  const {openExportFrame}=await import('studio/export-frame.mjs');
  const {relativeSpace}=await import('studio/exposure-render.mjs');
  const {exposureDraft}=await import('studio/exposure-verification.mjs');
  const {at}=await import('studio/geometry.mjs');
  const {documentSession}=await import('studio/model.mjs');
  const project=studio.snapshot(),input=document.querySelector('body > input[data-exposure-proof]');
  const files=Array.from(input?.files??[]);
  async function load(){
    const model=JSON.parse(await files.shift().text());
    documentSession(model);
    if(JSON.stringify(model.view)!==JSON.stringify(project.view))throw Error('原稿和工程的取景不同，请先对齐画幅');
    return model;
  }
  const models={before:project};
  if(saved)models.after=await load();
  else if(report?.proposal)models.after=exposureDraft(project,report);
  if(reference)models.reference=await load();
  if(seam){
    const {openSeam}=await import('studio/exposure-area.mjs');
    const stage=await openSeam(models,seam),{width:w,height:h}=stage.data.grid;
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    async function layers(i){
      const frames=await stage.render(i),values={};
      for(const [name,pixels] of Object.entries(frames)){
        ctx.putImageData(new ImageData(pixels,w,h),0,0);
        values[name]=canvas.toDataURL().split(',')[1];
      }
      return values;
    }
    return {data:stage.data,render:layers};
  }
  const samples=[{name:'静止',pose:report.referencePose},...report.samples];
  async function contactView(){
    const {back,roi}=report.rule,stage=await openExportFrame(project,{});
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    try{
      const group=stage.svg.getElementById(back);
      for(const {time,pose} of samples){
        const state=stage.render(time,pose,true);
        const map=state.modeling.meshes[back]?.surfaceMap;
        const matrix=map?null:relativeSpace(stage.svg,group);
        // A deformed patch can bend past the polygon's corners. Include the
        // whole mesh when a hand-selected camera has not been supplied.
        const points=map?map.svg:roi.map(p=>at(matrix,p));
        for(const [x,y] of points){
          left=Math.min(left,x);right=Math.max(right,x);
          top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
      }
    }finally{stage.close();}
    const margin=Math.max(right-left,bottom-top)/4;
    return [left-margin,top-margin,right-left+2*margin,bottom-top+2*margin];
  }
  view??=await contactView();
  const height=Math.max(1,Math.round(width*view[3]/view[2]));
  const stages={};
  for(const [key,m] of Object.entries(models))
    stages[key]=await openExportFrame(m,{view,width,height,rasterizer:'tiled'});
  async function render(i){
    const {time,pose}=samples[i],values={};
    for(const [key,stage] of Object.entries(stages)){
      const canvas=await stage.pixels(time,pose);
      values[key]=canvas.toDataURL().split(',')[1];
    }
    return values;
  }
  return {view,width,height,render};
}
