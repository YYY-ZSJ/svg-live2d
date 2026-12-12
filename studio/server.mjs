import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {pack,mutateFile,recoveryCopy} from './storage.mjs';
import {documentSession,indexTree} from './model.mjs';
import {readSelection} from './workspace-selection.mjs';
import {inspectStructure} from './structure-inspection.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {capabilities} from './capabilities.mjs';
import {displayRasterService} from './display-raster-service.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {physicsAt} from './dynamics.mjs';
import {svgSupport} from './svg-support.mjs';
import {indexLayers,queryLayers} from './layer-tree.mjs';
import {analyzeSnapshot,isSnapshotAnalysis,reconstructRaster} from './vision-service.mjs';
// A transaction may carry an embedded project asset in base64.
const maxCommandBytes=32*1024*1024;

export async function postLive(base, command) {
  const url=new URL(base);
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)) throw Error('实时会话使用本机地址');
  const state=await (await fetch(new URL('/api/state',url))).json();
  const response=await fetch(new URL('/api/command',url),{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({expectRevision:state.revision,...command})});
  const result=await response.json();if(!response.ok) throw Error(result.error);return result;
}
export async function serve(file,port) {
  file=path.resolve(file);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('端口无效');
  const readModel=()=>JSON.parse(fs.readFileSync(file,'utf8')), initial=readModel();
  let revision=initial.revision, savedPose=JSON.stringify(initial.pose);
  const selectionOf=m=>readSelection(m,indexTree(m.source.svg));
  let selection=selectionOf(initial);
  const workspace=initial.workspace??{},animated=workspace.mode==='animation';
  const initialTime=animated&&Number.isFinite(workspace.time)?Math.max(0,Math.min(initial.animation.duration,workspace.time)):0;
  let clock={mode:animated?'animation':'pose',time:initialTime,playing:animated&&workspace.playing===true,stamp:Date.now(),sequence:0};
  const clients=new Set(), state=()=>({revision,clock,selection});
  const broadcast=()=>{for(const client of clients)client.write('data: '+JSON.stringify(state())+'\n\n');};
  function transport(cmd,duration){
    const time=Number(cmd.time??0),mode=cmd.mode??'animation';
    if(!Number.isFinite(time)||time<0||time>duration||!['pose','animation'].includes(mode)||typeof cmd.playing!=='boolean')throw Error('播放指令无效');
    clock={mode,time,playing:cmd.playing&&mode==='animation',stamp:Date.now(),sequence:clock.sequence+1};
  }
  function adopt(model,showPose=false) {
    const pose=JSON.stringify(model.pose);
    if(showPose||pose!==savedPose)transport({mode:'pose',time:0,playing:false},model.animation.duration);
    savedPose=pose;revision=model.revision;selection=selectionOf(model);
  }
  const raster=displayRasterService();
  const server=http.createServer(async(req,res)=>{
    const json=(value,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
    try {
      const local='127.0.0.1:'+server.address().port;
      if(![local,'localhost:'+server.address().port].includes(req.headers.host))return json({error:'需要本机会话'},403);
      const url=new URL(req.url,'http://'+local),route=url.pathname;
      if(route==='/api/events' && req.method==='GET'){
        res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
        clients.add(res);res.write('data: '+JSON.stringify(state())+'\n\n');req.on('close',()=>clients.delete(res));return;
      }
      if(req.method==='GET'){
        if(route==='/api/state')return json(state());
        if(route==='/api/properties')return json(propertiesAt(readModel(),Number(url.searchParams.get('time')??NaN)));
        if(route==='/api/physics')return json(physicsAt(readModel(),Number(url.searchParams.get('time')??NaN)));
        if(route==='/api/capabilities')return json(capabilities('live',url.searchParams.get('op')??undefined));
        if(route==='/api/selection')return json(selection);
        if(route==='/api/review-structure')return json(inspectStructure(readModel(),url.searchParams.get('id')));
        if(route==='/api/resources')return json(resourceInfo(readModel(),url.searchParams.get('uri')??undefined));
        if(route==='/api/fingerprint')return json({sha256:sourceFingerprint(readModel())});
        if(route==='/api/diagnostics')return json(svgSupport(readModel()));
        if(route==='/api/layers')return json(queryLayers(indexLayers(readModel().source.svg),JSON.parse(url.searchParams.get('q')??'{}')));
        if(route==='/api/recovery'){
          if(!fs.existsSync(file+'.bak'))return json({error:'还没有上一版工程备份'},404);
          return json(recoveryCopy(file).model);
        }
        if(route==='/api/project')return json(readModel());
        if(route==='/api/object')return json(documentSession(readModel()).inspect(url.searchParams.get('id')));
        if(route==='/'||route==='/player'){
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
          res.end(pack(readModel(),route==='/'?'editor':'player',true));return;
        }
      }
      if(!['/api/command','/api/preview','/api/raster-png'].includes(route)||req.method!=='POST')return json({error:'未知接口'},404);
      if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return json({error:'需要本机会话'},403);
      const chunks=[];let bytes=0;
      for await(const part of req){bytes+=part.length;if(bytes>maxCommandBytes)return json({error:'单次事务超过 32 MiB'},413);chunks.push(part);}
      const body=Buffer.concat(chunks).toString('utf8');
      if(route==='/api/raster-png'){
        if(req.headers['content-type']!=='image/svg+xml')return json({error:'本机合成器需要 SVG 画面'},415);
        const png=await raster.render(body);
        res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});res.end(png);return;
      }
      const cmd=JSON.parse(body), m=readModel();
      if(m.revision!==revision){adopt(m);broadcast();}
      if(cmd.expectRevision!==revision)return json({error:'工程版本冲突',revision},409);
      if(cmd.expectSelectionSequence!==undefined&&cmd.expectSelectionSequence!==selectionOf(m).sequence)return json({error:'选区版本冲突',selection:selectionOf(m)},409);
      if(route==='/api/preview')return json(documentSession(m).preview(cmd));
      if(cmd.op==='structure.fromRaster')return json(await reconstructRaster(cmd));
      if(isSnapshotAnalysis(cmd.op)){
        const candidate=await analyzeSnapshot(m,cmd.op,cmd);
        if(readModel().revision!==m.revision)return json({error:'视觉分析期间工程已改动，请重试',revision:readModel().revision},409);
        return json(candidate);
      }
      if(cmd.op==='transport')transport(cmd,m.animation.duration);
      else {
        mutateFile(file,cmd);
        adopt(readModel(),cmd.op==='pose'||(cmd.op==='batch'&&cmd.commands.some(c=>c.op==='pose')));
      }
      broadcast();return json(state());
    }catch(e){json({error:e.message},400);}
  });
  await new Promise((ok,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',ok);});
  // Windows reports long file names even for a short TEMP path (libuv #5010).
  const watchDir=fs.realpathSync.native(path.dirname(file));
  const watcher=fs.watch(watchDir,(_event,name)=>{
    if(name!==path.basename(file))return;
    try{const m=readModel();if(m.revision!==revision||m.workspace?.selectionRevision!==undefined&&m.workspace.selectionRevision!==selection.sequence){adopt(m);broadcast();}}catch{/* Atomic edit is still in progress. */}
  });
  server.on('close',()=>{watcher.close();raster.close();});
  console.log('http://127.0.0.1:'+server.address().port);
}
