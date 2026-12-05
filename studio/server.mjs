import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {pack,mutateFile} from './storage.mjs';
import {documentSession} from './model.mjs';
import {analyzeSnapshot,reconstructRaster} from './vision-service.mjs';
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
  let clock={mode:'pose',time:0,playing:false,stamp:Date.now(),sequence:0};
  const clients=new Set(), state=()=>({revision,clock});
  const broadcast=()=>{for(const client of clients)client.write('data: '+JSON.stringify(state())+'\n\n');};
  function transport(cmd,duration){
    const time=Number(cmd.time??0),mode=cmd.mode??'animation';
    if(!Number.isFinite(time)||time<0||time>duration||!['pose','animation'].includes(mode)||typeof cmd.playing!=='boolean')throw Error('播放指令无效');
    clock={mode,time,playing:cmd.playing&&mode==='animation',stamp:Date.now(),sequence:clock.sequence+1};
  }
  function adopt(model,showPose=false) {
    const pose=JSON.stringify(model.pose);
    if(showPose||pose!==savedPose)transport({mode:'pose',time:0,playing:false},model.animation.duration);
    savedPose=pose;revision=model.revision;
  }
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
        if(route==='/api/project')return json(readModel());
        if(route==='/api/object')return json(documentSession(readModel()).inspect(url.searchParams.get('id')));
        if(route==='/'||route==='/player'){
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
          res.end(pack(readModel(),route==='/'?'editor':'player',true));return;
        }
      }
      if(!['/api/command','/api/preview'].includes(route)||req.method!=='POST')return json({error:'未知接口'},404);
      if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return json({error:'需要本机会话'},403);
      const chunks=[];let bytes=0;
      for await(const part of req){bytes+=part.length;if(bytes>maxCommandBytes)return json({error:'单次事务超过 32 MiB'},413);chunks.push(part);}
      const cmd=JSON.parse(Buffer.concat(chunks).toString('utf8')), m=readModel();
      if(m.revision!==revision){adopt(m);broadcast();}
      if(cmd.expectRevision!==revision)return json({error:'工程版本冲突',revision},409);
      if(route==='/api/preview')return json(documentSession(m).preview(cmd));
      if(cmd.op==='structure.fromRaster')return json(await reconstructRaster(cmd));
      if(cmd.op==='structure.vision'||cmd.op==='structure.reviewPaint'){
        const candidate=await analyzeSnapshot(m,{reviewPaint:cmd.op==='structure.reviewPaint'});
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
  const watcher=fs.watch(path.dirname(file),(_event,name)=>{
    if(name!==path.basename(file))return;
    try{const m=readModel();if(m.revision!==revision){adopt(m);broadcast();}}catch{/* Atomic edit is still in progress. */}
  });
  server.on('close',()=>watcher.close());
  console.log('http://127.0.0.1:'+server.address().port);
}
