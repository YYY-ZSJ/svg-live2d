import fs from 'node:fs';
import path from 'node:path';
import {home,pack,exportSdk,phaserEntries,mutateFile,recoverFile} from './storage.mjs';
import {exportStream} from './stream-export.mjs';
import {exportScene} from './scene-export.mjs';
import {serve,postLive} from './server.mjs';
import {spawnSync} from 'node:child_process';
import {documentSession,pointsOf,svgXml,sample} from './model.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {blankProject} from './project-settings.mjs';
import {reviewModelIdentity} from './review-clock.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {materialInput} from './structure-material-input.mjs';
import {readSelection} from './workspace-selection.mjs';
import {boxSelection} from './vector-selection.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {physicsAt} from './dynamics.mjs';
import {inspectStructure} from './structure-inspection.mjs';
import {capabilities} from './capabilities.mjs';
import {vectorArtIssues} from '../svg-live2d/template/vector-art.mjs';
import {svgSupport} from './svg-support.mjs';
import {indexLayers,queryLayers} from './layer-tree.mjs';

const pythonTools={exposure:'exposure.py',psd:'psd_cli.py','scene-render':'scene_render.py',analyze:'vision_structure.py','analyze-anime':'vision_anime_structure.py','review-anime':'vision_anime_refine.py','review-paint':'vision_review.py','review-footwear':'vision_footwear.py',
  'native-pairs':'native_strand_pairs.py',
  'source-samples':'source_samples.py',
  'motion-targets':'vision_motion_targets.py',
  'rgb-pairs':'rgb_strand_pairs.py',
  'ridge-paint':'ridge_paint.py',
  'surface-span':'native_surface_span.py',
  'pair-materials':'native_pair_materials.py',
  'crossing-coverage':'crossing_coverage.py','native-orders':'vision_native_orders.py','ink-companions':'vision_ink_companions.py','limb-ownership':'limb_ownership.py','source-stroke':'source_stroke.py','export-media':'export_media.py',replay:'replay_take.py','audit-motion':'audit_motion.py'};
const [op,file,arg,...rest]=process.argv.slice(2);
const brief=['ai','interact','face-plan','scene-plan','asset','binding-brief','binding-plan'].includes(op);
async function run() {
  if(op==='ai'){
    const result=await (await import('./ai-cli.mjs')).runAI(process.argv.slice(3));
    if(result?.ok===false){console.error(JSON.stringify(result));process.exitCode=2;return;}
    return result;
  }
  if(op==='interact')return (await import('./interaction-plan.mjs')).interactionCommand(file,arg,...rest);
  if(op==='face-plan')return (await import('./face-plan.mjs')).facePlanCommand(file,arg,...rest);
  if(op==='scene-plan')return (await import('./scene-plan.mjs')).scenePlan(file,arg,...rest);
  if(op==='asset')return (await import('./interop-asset.mjs')).assetCommand(process.argv.slice(3));
  if(op==='binding-brief'||op==='binding-plan')return (await import('./binding-brief.mjs')).bindingFile(op,file,arg,...rest);
  if(op==='capabilities')return capabilities('file',file);
  if(!op || !file) throw Error('用法：node studio/cli.mjs ai|new|info|inspect|selection|box-selection|points|preview|apply|undo|redo|sample|events|svg|pack|psd-editor|sdk|stream|scene|scene-render|observe|render|serve|live|recover|resources|analyze|review-paint 工程 [参数]');
  if(op==='psd-editor')return (await import('./psd-editor.mjs')).exportPsdEditor(file,arg);
  if(op==='scene')return exportScene(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')),arg);
  if(op==='recover'){
    if(rest.length && (rest.length!==1 || rest[0]!=='--latest-valid'))throw Error('用法：recover 原工程 新文件 [--latest-valid]');
    return recoverFile(file,arg,rest.length===1);
  }
  if(op==='new'){
    const model=blankProject(arg??'新角色',Number(rest[0]??512),Number(rest[1]??768));
    fs.writeFileSync(file,JSON.stringify(model),{flag:'wx'});return {project:file,view:model.view};
  }
  if(op==='serve') { await serve(file,Number(arg??4173));return; }
  if(Object.hasOwn(pythonTools,op)){
    const python=(op==='analyze-anime'&&process.env.SVG_STUDIO_ANIME_PYTHON)||process.env.PYTHON||'python';
    const result=spawnSync(python,['-B','-X','utf8',path.join(home,pythonTools[op]),...process.argv.slice(3)],{stdio:'inherit'});
    if(result.error)throw result.error;if(result.status!==0)process.exitCode=result.status??1;return;
  }
  if(op==='live') return postLive(file,JSON.parse(fs.readFileSync(arg==='-'?0:arg,'utf8').replace(/^\uFEFF/,'')));
  if(['apply','redo','undo'].includes(op)) {
    const command=op==='apply'?JSON.parse(fs.readFileSync(arg==='-'?0:arg,'utf8').replace(/^\uFEFF/,'')):{op};
    return mutateFile(file, command);
  }
  const model=JSON.parse(fs.readFileSync(file==='-'?0:file,'utf8')), savedVersion=model.version,session=documentSession(model);
  if(op==='material-input')return materialInput(model);
  if(op==='review-identity')return {sha256:reviewModelIdentity(model)};
  if(op==='fingerprint')return {sha256:sourceFingerprint(model)};
  if(op==='inspect')return session.inspect(arg);
  if(op==='review-structure')return inspectStructure(model,arg);
  if(op==='diagnostics' && arg==='--pure-vector'){
    const issues=vectorArtIssues(model.source,model.provenance);
    if(issues.length)process.exitCode=1;
    return {passed:issues.length===0,scope:'resources-and-known-drafts',issues};
  }
  if(op==='diagnostics')return svgSupport(model);
  if(op==='layers')return queryLayers(indexLayers(model.source.svg),arg?JSON.parse(arg):{});
  if(op==='selection')return readSelection(model,session.index);
  if(op==='box-selection')return boxSelection(model,session.index,JSON.parse(arg),{mode:rest[0]??'contains'});
  if(op==='events')return motionEventsBetween(model,Number(arg),Number(rest[0]),{includeStart:rest.includes('--include-start')});
  if(op==='properties')return propertiesAt(model,Number(arg));
  if(op==='physics')return physicsAt(model,Number(arg));
  if(op==='resources')return resourceInfo(model,arg);
  if(op==='preview'){
    const command=JSON.parse(fs.readFileSync(arg==='-'?0:arg,'utf8').replace(/^\uFEFF/,''));
    const draft=session.preview(command);
    if(rest[0]){
      if(path.resolve(rest[0])===path.resolve(file))throw Error('草案输出须另存');
      fs.writeFileSync(rest[0],JSON.stringify(draft.model));
    }
    return {baseRevision:draft.baseRevision,revision:draft.revision,cursor:draft.cursor,draft:rest[0]??null};
  }
  if(op==='info') return {title:model.title,format:model.format,savedVersion,version:model.version,revision:model.revision,historyCursor:model.history.cursor,
    paths:[...session.index.values()].filter(n=>n[0]==='path').length,parameters:model.rig.parameters,
    surfaces:model.rig.surfaces.map(s=>s.id),strands:model.rig.strands.length,selection:{...model.inspection,...readSelection(model,session.index),selected:readSelection(model,session.index).ids.at(-1)??null},view:model.view};
  if(op==='points') {const n=session.index.get(arg);if(n?.[0]!=='path')throw Error('需要 path ID');return pointsOf(n[1].d).map(({span,...p},i)=>({index:i,...p}));}
  if(op==='sample') return sample(model,Number(arg));
  if(op==='svg') {fs.writeFileSync(arg,svgXml(model.source.svg));return {svg:arg};}
  if(op==='stream'){
    const options=[...rest],folder=options[0]==='--profile'?null:options.shift();
    if(options.length&&(options.length!==2||options[0]!=='--profile'))
      throw Error('用法：stream 工程 直播页 [本机识别目录] [--profile 直播设置.json]');
    return exportStream(model,arg,folder,options[1]);
  }
  if(op==='sdk')return exportSdk(model,arg,rest.includes('--phaser')?phaserEntries:[]);
  if(op==='pack') {fs.writeFileSync(arg,pack(model,rest[0]??'editor'));return {html:arg};}
  if(['observe','render'].includes(op)) {
    const result=spawnSync(process.env.PYTHON??'python',['-X','utf8',path.join(home,'observe.py'),op,file,arg,...rest],{stdio:'inherit'});
    if(result.error) throw result.error;if(result.status!==0) process.exitCode=result.status??1;return;
  }
  throw Error('未知命令 '+op);
}
try { const result=await run();if(result) console.log(JSON.stringify(result,null,brief?0:2)); }
catch(e) {
  if(brief)console.error(JSON.stringify({ok:false,error:String(e.message).slice(0,480),at:e.at,hint:e.hint}));
  else console.error(e.message);
  process.exitCode=1;
}
