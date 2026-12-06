import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {documentSession} from './model.mjs';
import {sourceFingerprint} from './source-identity.mjs';
const execute=promisify(execFile);
const program=fileURLToPath(new URL('./vision_structure.py',import.meta.url));
const analyzers={
  'structure.sampleSource':fileURLToPath(new URL('./source_samples.py',import.meta.url)),
  'structure.motionTargets':fileURLToPath(new URL('./vision_motion_targets.py',import.meta.url)),
  'crossing.measureCoverage':fileURLToPath(new URL('./crossing_coverage.py',import.meta.url)),
  'structure.footwearReview':fileURLToPath(new URL('./vision_footwear.py',import.meta.url)),
  'structure.nativePairs':fileURLToPath(new URL('./native_strand_pairs.py',import.meta.url)),
  'structure.rgbPairs':fileURLToPath(new URL('./rgb_strand_pairs.py',import.meta.url)),
  'structure.ridgePaint':fileURLToPath(new URL('./ridge_paint.py',import.meta.url)),
  'structure.surfaceSpan':fileURLToPath(new URL('./native_surface_span.py',import.meta.url)),
  'structure.measurePairMaterials':fileURLToPath(new URL('./native_pair_materials.py',import.meta.url)),
  'structure.limbMeasure':fileURLToPath(new URL('./limb_ownership.py',import.meta.url)),
  'structure.vision':program,'structure.animeVision':fileURLToPath(new URL('./vision_anime_structure.py',import.meta.url)),
  'structure.animeRefine':fileURLToPath(new URL('./vision_anime_refine.py',import.meta.url)),
  'structure.inkMeasure':fileURLToPath(new URL('./vision_ink_companions.py',import.meta.url)),
  'structure.reviewPaint':fileURLToPath(new URL('./vision_review.py',import.meta.url)),
  'structure.nativeMeasure':fileURLToPath(new URL('./vision_native_orders.py',import.meta.url))
};
async function inWorkspace(run) {
  const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'svg-studio-vision-'));
  try{return await run(scratch);}
  finally {await fs.rm(scratch,{recursive:true,force:true});}
}
export const isSnapshotAnalysis=op=>Object.hasOwn(analyzers,op);
const runVision=(args,script=program,python=process.env.PYTHON??'python')=>execute(python,['-B','-X','utf8',script,...args],{windowsHide:true,maxBuffer:1024*1024});
function fusionArgs(mode){
  if(mode==='adjacent')return ['--adjacent-paints'];
  if(typeof mode!=='boolean')throw Error('fusion 应为布尔值或 adjacent');
  return mode?['--fusion']:[];
}
function animeRefineArgs({withoutExpert=false,fusion=false,part,region,direction}={}){
  if(typeof withoutExpert!=='boolean')throw Error('withoutExpert 应为布尔值');
  if(fusion&&withoutExpert)throw Error('双解析器材质融合需要启用独立解析器');
  const args=fusionArgs(fusion);
  if(withoutExpert)args.push('--without-expert');
  if(part===undefined&&region===undefined&&direction===undefined)return args;
  const numbers=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
  if(typeof part!=='string'||!part.length||!numbers(region,4)||region[2]<=region[0]||region[3]<=region[1])throw Error('需要部件和有效的左上右下 SVG 动作范围');
  args.push('--part='+part,'--region',...region.map(String));
  if(direction!==undefined){
    if(!numbers(direction,2)||!direction.some(v=>v!==0))throw Error('发根至发梢方向必须是非零二维向量');
    args.push('--direction',...direction.map(String));
  }
  return args;
}
export function analyzeSnapshot(model,operation='structure.vision',options={}) {
  if(!isSnapshotAnalysis(operation))throw Error('未知分析操作');
  return inWorkspace(async scratch=>{
    const project=path.join(scratch,'source.json'),candidate=path.join(scratch,'candidate.json');
    await fs.writeFile(project,JSON.stringify(model),'utf8');
    const python=operation==='structure.animeVision'?process.env.SVG_STUDIO_ANIME_PYTHON:undefined;
    const args=operation==='structure.animeRefine'?animeRefineArgs(options):[];
    if(operation==='structure.reviewPaint'&&options.method!==undefined){
      if(!['color','context'].includes(options.method))throw Error('请选择原画颜色或视觉特征复核');
      args.push('--method',options.method);
    }
    if(operation==='structure.motionTargets'){
      const {region,kind,limit=8}=options;
      if(typeof kind!=='string'||!Array.isArray(region)||region.length!==4||!region.every(Number.isFinite)||
          !Number.isInteger(limit)||limit<1||limit>64)throw Error('需要材质、四个静止 SVG 坐标和 1–64 个候选');
      args.push('--kind='+kind,'--region',...region.map(String),'--limit',String(limit));
    }
    if(operation==='structure.ridgePaint'){
      const saved=model.structure?.ridgeReviews?.find(r=>r.id===options.review);
      if(!saved)throw Error('请选择已经保存的像素判断');
      if(saved.observation.sourceFingerprint!==sourceFingerprint(model))throw Error('原稿已变化，请重新检查像素候选');
      args.push('--review='+options.review);
    }
    if(operation==='structure.rgbPairs'){
      const side=options.pixelSize??768;
      if(!Number.isInteger(side)||side<128||side>1536)throw Error('整图像素长边须在 128 至 1536 内');
      args.push('--pixel-size',String(side));
      if(options.method!==undefined){
        if(!['ridges','contour-contacts','semantic-contacts','semantic-supported'].includes(options.method))throw Error('未知的可见色线测量方式');
        args.push('--method',options.method);
      }
      if(options.point!==undefined){
        if(!Array.isArray(options.point)||options.point.length!==2||!options.point.every(Number.isFinite))throw Error('点击的前件位置使用两个 SVG 坐标');
        args.push('--point',...options.point.map(String));
      }
    }
    if(operation==='structure.measurePairMaterials'){
      const side=options.pixelSize??768;
      if(typeof options.connection!=='string'||!options.connection||!Number.isInteger(side)||side<128||side>1536)
        throw Error('请选择一对已确认的描边，并在 128 至 1536 像素内测量');
      args.push('--connection='+options.connection,'--pixel-size',String(side));
    }
    if(operation==='structure.nativePairs'){
      const size=options.pixelSize??768;
      if(options.authoredOutlines!==undefined&&typeof options.authoredOutlines!=='boolean')throw Error('authoredOutlines 应为布尔值');
      if(options.authoredOutlines)args.push('--authored-outlines');
      if(!Number.isInteger(size)||size<16||size>2048)throw Error('原稿测量长边应为 16 至 2048 像素');
      if(options.whole===true){
        if(options.foreground!=null||options.view!=null)throw Error('整图检索不接受指定前件或裁切范围');
        args.push('--whole');
      }else if(typeof options.foreground==='string'&&options.foreground)args.push('--foreground='+options.foreground);
      else
        throw Error('请选择原稿前件并指定 16–2048 的测量长边');
      args.push('--pixel-size',String(size));
      if(options.view!==undefined){
        const v=options.view;
        if(!Array.isArray(v)||v.length!==4||!v.every(Number.isFinite)||v[2]<=0||v[3]<=0)throw Error('原稿取景框无效');
        args.push('--view',...v.map(String));
      }
    }
    if(['structure.vision','structure.animeVision'].includes(operation)&&options.hairMode!==undefined){
      if(!['sampled-fraction','single-interval','single-interval-wide'].includes(options.hairMode))throw Error('未知的发丝配对方式');
      args.push('--hair-mode',options.hairMode);
    }
    if(operation==='crossing.measureCoverage'){
      if(typeof options.rule!=='string'||!options.rule||![options.width,options.height].every(n=>Number.isInteger(n)&&n>0&&n<=8192))
        throw Error('需要已有曲线规则和 1–8192 的输出宽高');
      args.push('--rule='+options.rule,'--width',String(options.width),'--height',String(options.height));
    }
    if(operation==='structure.limbMeasure')for(const [key,flag] of Object.entries({
      terminals:'--terminals',localSpan:'--local-span',visibleOverlap:'--visible-overlap'})){
      if(options[key]!==undefined&&typeof options[key]!=='boolean')throw Error(key+' 应为布尔值');
      if(options[key])args.push(flag);
    }
    if(operation==='structure.sampleSource'){
      const side=options.pixelSize??640;
      if(options.islands!==undefined&&typeof options.islands!=='boolean')throw Error('islands 应为布尔值');
      if(options.islands)args.push('--islands');
      if(!Number.isInteger(side)||side<64||side>2048)throw Error('原画采样长边应在 64 至 2048 像素内');
      if(!Array.isArray(options.points)||!options.points.length)throw Error('请选择至少一个原画坐标');
      args.push('--side',String(side));
    }
    if(operation==='structure.surfaceSpan'){
      const side=options.pixelSize??768;
      if(!Number.isInteger(side)||side<128||side>1536||options.points?.length!==3)throw Error('请选择恰好三个原画点，长边为 128 至 1536 像素');
      args.push('--pixel-size',String(side));
    }
    if(['structure.sampleSource','structure.limbMeasure','structure.surfaceSpan'].includes(operation)&&options.points!==undefined){
      const points=options.points;
      const limit=operation==='structure.limbMeasure'?64:2048;
      if(!Array.isArray(points)||points.length>limit||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw Error('局部观察最多接受 '+limit+' 个有效的 SVG 坐标');
      const list=path.join(scratch,'points.json');await fs.writeFile(list,JSON.stringify(points));
      args.push('--points',list);
    }
    if(operation==='structure.inkMeasure'){
      if(typeof options.owner!=='string'||!options.owner)throw Error('需要主体源 path 的 ID');
      args.push('--owner='+options.owner);
      if(options.polygon!==undefined)args.push('--polygon',JSON.stringify(options.polygon));
      if(options.useDrawnRegion!==undefined){
        if(typeof options.useDrawnRegion!=='boolean')throw Error('useDrawnRegion 应为布尔值');
        if(options.useDrawnRegion)args.push('--use-drawn-region');
      }
      if(options.side!==undefined)args.push('--side',String(options.side));
      if(options.targets!==undefined){
        if(!Array.isArray(options.targets)||options.targets.some(id=>typeof id!=='string'||!id))throw Error('候选线稿应为源 ID 列表');
        args.push(...options.targets.map(id=>'--target='+id));
      }
    }
    if(operation==='structure.nativeMeasure'){
      for(const key of ['materials','borderDepth'])if(options[key]!==undefined&&typeof options[key]!=='boolean')throw Error(key+' 应为布尔值');
      if(options.materials&&options.borderDepth)throw Error('请选择成组去层测量或局部深度推断');
      if(options.materials)args.push('--materials');
      if(options.borderDepth)args.push('--border-depth');
      if(options.side!==undefined)args.push('--side',String(options.side));
    }
    await runVision([project,candidate,...args],analyzers[operation],python);
    return JSON.parse(await fs.readFile(candidate,'utf8'));
  });
}
export function reconstructRaster({data,title,maxSide=640,fusion=false}) {
  if(typeof data!=='string'||!data.length||typeof title!=='string'||!title.trim()||!Number.isSafeInteger(maxSide)||maxSide<64||maxSide>4096)throw Error('图片、工程名称或采样边长无效');
  const refine=fusionArgs(fusion);
  if(fusion&&maxSide>2048)throw Error('双解析器模式的采样长边应为 64 至 2048 像素');
  return inWorkspace(async scratch=>{
    const input=path.join(scratch,'input.png'),project=path.join(scratch,'project.json'),candidate=path.join(scratch,'candidate.json');
    await fs.writeFile(input,Buffer.from(data,'base64'));
    if(fusion)await runVision([input,candidate,'--side',String(maxSide),'--raster-project',project,...refine],analyzers['structure.animeVision']);
    else await runVision([input,candidate,'--raster','--max-side',String(maxSide),'--project',project]);
    const model=JSON.parse(await fs.readFile(project,'utf8'));
    if(fusion)documentSession(model).dispatch({op:'structure.import',value:JSON.parse(await fs.readFile(candidate,'utf8'))});
    model.title=title.trim();
    return model;
  });
}
