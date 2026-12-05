import fs from 'node:fs';
import path from 'node:path';
import {home,pack,mutateFile} from './storage.mjs';
import {serve,postLive} from './server.mjs';
import {spawnSync} from 'node:child_process';
import {documentSession,pointsOf,svgXml,sample} from './model.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {blankProject} from './project-settings.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const [op,file,arg,...rest]=process.argv.slice(2);
async function run() {
  if(!op || !file) throw Error('用法：node studio/cli.mjs new|info|inspect|points|preview|apply|undo|redo|sample|svg|pack|observe|render|serve|live|resources|analyze|review-paint 工程 [参数]');
  if(op==='new'){
    const model=blankProject(arg??'新角色',Number(rest[0]??512),Number(rest[1]??768));
    fs.writeFileSync(file,JSON.stringify(model),{flag:'wx'});return {project:file,view:model.view};
  }
  if(op==='serve') { await serve(file,Number(arg??4173));return; }
  if(op==='analyze'||op==='review-paint'){
    const script=op==='analyze'?'vision_structure.py':'vision_review.py';
    const result=spawnSync(process.env.PYTHON??'python',['-B','-X','utf8',path.join(home,script),file,arg,...rest],{stdio:'inherit'});
    if(result.error)throw result.error;if(result.status!==0)process.exitCode=result.status??1;return;
  }
  if(op==='live') return postLive(file,JSON.parse(fs.readFileSync(arg==='-'?0:arg,'utf8').replace(/^\uFEFF/,'')));
  if(['apply','redo','undo'].includes(op)) {
    const command=op==='apply'?JSON.parse(fs.readFileSync(arg==='-'?0:arg,'utf8').replace(/^\uFEFF/,'')):{op};
    return mutateFile(file, command);
  }
  const model=JSON.parse(fs.readFileSync(file==='-'?0:file,'utf8')), savedVersion=model.version,session=documentSession(model);
  if(op==='fingerprint')return {sha256:sourceFingerprint(model)};
  if(op==='inspect')return session.inspect(arg);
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
    surfaces:model.rig.surfaces.map(s=>s.id),strands:model.rig.strands.length,selection:model.inspection,view:model.view};
  if(op==='points') {const n=session.index.get(arg);if(n?.[0]!=='path')throw Error('需要 path ID');return pointsOf(n[1].d).map(({span,...p},i)=>({index:i,...p}));}
  if(op==='sample') return sample(model,Number(arg));
  if(op==='svg') {fs.writeFileSync(arg,svgXml(model.source.svg));return {svg:arg};}
  if(op==='pack') {fs.writeFileSync(arg,pack(model,rest[0]??'editor'));return {html:arg};}
  if(['observe','render'].includes(op)) {
    const result=spawnSync(process.env.PYTHON??'python',['-X','utf8',path.join(home,'observe.py'),op,file,arg,...rest],{stdio:'inherit'});
    if(result.error) throw result.error;if(result.status!==0) process.exitCode=result.status??1;return;
  }
  throw Error('未知命令 '+op);
}
try { const result=await run();if(result) console.log(JSON.stringify(result,null,2)); }
catch(e) {console.error(e.message);process.exitCode=1;}
