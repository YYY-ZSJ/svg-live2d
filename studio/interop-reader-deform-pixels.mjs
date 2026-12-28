// Only invoke from the pixel regression with a trusted local 4.2 reader.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {prepareImport,exportFormat} from './interop.mjs';
import {atlasTextures} from './interop-asset-textures.mjs';
import {cuffFixture,reweight,retouch} from './test_interop_deform_curve_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';

const format='spine-4.2',origin=[50,70];
function clippedSource(){
  const {data}=cuffFixture();
  data.slots.unshift({name:'cut',bone:'base',attachment:'window'});
  data.skins[0].attachments.cut={window:{type:'clipping',end:'sleeve',vertexCount:5,
    vertices:[4,15,64,18,74,5,68,-17,10,-19]}};
  for(const name of ['swing','ripple']){
    const deform=[{},{time:.5,offset:2,vertices:[-18,0,-16,6]},{time:1}];
    data.animations[name].attachments.default.cut={window:{deform}};
  }
  return data;
}

async function prepare({atlas,packed}){
  const source=packed??clippedSource(),{model}=cuffFixture();
  model.source.svg.length=2;
  const session=documentSession(model);
  const plan=prepareImport(model,format,source,{origin,animation:false,textures:await atlasTextures(atlas)});
  assert.deepEqual(plan.report.losses,[]);
  session.dispatch(plan.command);
  function state(){
    const saved=structuredClone(model);
    saved.history={cursor:0,entries:[]};
    const {data,report}=exportFormat(model,format);
    // Plain skeleton JSON relies on the matching atlas passed to the reader.
    assert.equal(report.losses.length,1);
    assert.match(report.losses[0],/^JSON 引用外部图集/);
    return {model:saved,data};
  }
  if(packed)return {reopened:state()};
  const original=state();
  session.dispatch(reweight);
  const weighted=state();
  // This fixture binds the full 80x40 PNG. The original SVG bound the
  // same image in a 40x20 material frame, so the retouch vector doubles.
  const edit=structuredClone(retouch);
  edit.weights.offsets.id=model.rig.meshLinks.find(x=>x.ownDeform).id;
  edit.weights.offsets.set[0]=[.625,2,2,4];
  session.dispatch(prepareEdit(session,edit).command);
  return {source,original,weighted,edited:state()};
}

function frame(core,s,clip,time){
  s.setToSetupPose();
  clip.apply(s,-1,time,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
  s.updateWorldTransform(core.Physics?.update);
  const cutter=new core.SkeletonClipping();
  const start=s.findSlot('cut'),slot=s.findSlot('sleeve'),mesh=slot.getAttachment();
  const mask=start.getAttachment(),points=[];
  const window=[];
  mask.computeWorldVertices(start,0,mask.worldVerticesLength,window,0,2);
  cutter.clipStart(start,mask);
  assert.ok(cutter.isClipping());
  mesh.computeWorldVertices(slot,0,mesh.worldVerticesLength,points,0,2);
  const vertices=(raw,uv,stride)=>{
    const out=[];
    for(let p=0,i=0;p<raw.length;p+=stride,i+=2)
      out.push([raw[p]+origin[0],origin[1]-raw[p+1],uv?uv[i]:raw[p+6],uv?uv[i+1]:raw[p+7]]);
    return out;
  };
  cutter.clipTriangles(points,points.length,mesh.triangles,mesh.triangles.length,mesh.uvs,slot.color,new core.Color(0,0,0,1),false);
  assert.equal(cutter.clippedVertices.length%8,0);
  const result={window:window.map((v,i)=>i%2?origin[1]-v:origin[0]+v),bare:[vertices(points,mesh.uvs,2),[...mesh.triangles]],
    clipped:[vertices(cutter.clippedVertices,null,8),[...cutter.clippedTriangles]]};
  cutter.clipEndWithSlot(slot);
  assert.ok(!cutter.isClipping());
  return result;
}

function render(core,{atlas,variants,times}){
  const texture=new core.TextureAtlas(atlas);
  assert.equal(texture.pages.length,1);
  const result={};
  for(const [key,input] of Object.entries(variants)){
    const data=new core.SkeletonJson(new core.AtlasAttachmentLoader(texture)).readSkeletonData(input);
    const s=new core.Skeleton(data);
    const rows=[];
    for(const name of ['swing','ripple'])for(const skin of ['default','special','jade']){
      s.setSkinByName(skin);
      const clip=data.findAnimation(name);
      for(const t of times)rows.push({name,skin,t,...frame(core,s,clip,t)});
    }
    result[key]=rows;
  }
  return result;
}

const request=JSON.parse(fs.readFileSync(0,'utf8'));
const sdk=process.argv[2];
if(sdk){
  const core=vm.runInNewContext(fs.readFileSync(sdk,'utf8')+'\nspine;',{console,performance});
  console.log(JSON.stringify(render(core,request)));
}else console.log(JSON.stringify(await prepare(request)));
