import fs from 'node:fs';
import path from 'node:path';
import {runtimeModel} from './web-runtime.mjs';
import {sceneFormat,newFilm,checkFilm} from './scene-model.mjs';
import {exportScene} from './scene-export.mjs';
import {actorProject,editActor,instanceProject} from './scene-actor-edit.mjs';
import {scenePickTable} from './scene-pick.mjs';
import {sceneBrief,sceneSummary} from './scene-brief.mjs';
import {scenePatch} from './scene-patch.mjs';
import {reviewSceneMix} from './scene-audio-review.mjs';
import {sceneProof,shotProofFrames} from './scene-sheet.mjs';
import {createFile} from './storage.mjs';
import {atField,fieldsOnly,requireList,composeScene} from './scene-recipe.mjs';

export const scenePlanHelp={
  usage:'scene-plan 计划|影片|- [新片.json] [--patch 旧片] [--model 原稿.json] [--instance 出场.json] [--html 页.html] [--wav 声.wav] [--sheet 图.png]',
  files:'素材相对计划，stdin/输出相对当前目录。仅新建。--patch 查重出段。',
  edit:'shot/actor 零起或唯一名，frame 局部帧，focus.absolute 全片帧。--instance 带出场层并暂停。',
  fork:'edits:[{shot:1,actor:0,fork:"b",do:{…}}]。独用改 model，resume 接 --model 历史。instance:"稿.json" 替 do 回装。选片 repair 用新 fork。',
  audio:'{shot:1,cue:0,shift:-2,volume:0.6} 省略 shot 改总轨。focus:{mix:[0,48]} 试听。',
  find:'focus:{find:"回应",kind:"shot"} 查 actor overlay layer clip caption cue。',
  pick:'focus:{pick:{frame:88,pixels:[1280,720],points:[[889,360]]}} 全片帧或 at 秒。hit:true 查绘片，impact:true 查色差，detail:"table"。',
  sample:'studio/examples/scene-plan.json',
  examples:[
    {models:{a:'studio/examples/crystal.svgrig.json',b:'studio/examples/performance-evidence/mouse-speech.svgrig.json'},shots:[
      {frames:48,actors:['a']},
      {frames:72,actors:['a',{model:'b',x:889,clip:'dialogue',overlay:{start:.2,drivePendulums:false}}]}]},
    {source:'reply.scene.json',edits:[{shot:1,actor:'b',frame:40,x:895}],focus:{shot:1,actor:'b',frame:40,parameters:['yaw','mouthOpen']}}
  ]
};

const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const pictureTypes={'.png':'png','.jpeg':'jpeg','.jpg':'jpeg','.webp':'webp'};
function imageSource(file){
  const type=pictureTypes[path.extname(file).toLowerCase()];
  if(!type)throw Error('背景图片支持 PNG、JPEG 或 WebP');
  const data=fs.readFileSync(file),header=data.subarray(0,12);
  const match={png:header.toString('hex').startsWith('89504e470d0a1a0a'),
    jpeg:header.toString('hex').startsWith('ffd8ff'),webp:/^RIFF....WEBP$/s.test(header.toString('latin1'))};
  if(!match[type])throw Error('图片文件头与扩展名不符');
  return 'data:image/'+type+';base64,'+data.toString('base64');
}
function group(id,value,resolve){
  const row=typeof value==='string'?{color:value}:value;
  fieldsOnly(row,['name','color','layers']);
  const layers=requireList(row.layers??[],'layers').map((p,i)=>atField('layers['+i+']',()=>{
    const spec=typeof p==='string'?{file:p}:p;
    fieldsOnly(spec,['file','name','x','y','scale','depth','opacity']);
    const {file,...extra}=spec,url=imageSource(resolve(file));
    return {name:path.basename(file),url,opacity:1,depth:0,x:0,y:0,scale:1,...extra};
  }));
  return {id,name:row.name??id,color:row.color??'#253956',layers};
}
function assets(film,plan,resolve){
  const readers={
    models:(id,file)=>({id,model:runtimeModel(read(resolve(file)))}),
    groups:(id,row)=>group(id,row,resolve),
    sounds:(id,file)=>({id,name:path.basename(file),mime:'audio/wav',data:fs.readFileSync(resolve(file),'base64')})
  };
  for(const [kind,load] of Object.entries(readers)){
    const rows=film[kind],entries=plan[kind];
    if(entries===undefined)continue;
    if(!entries||typeof entries!=='object'||Array.isArray(entries))throw Object.assign(Error(kind+' 需要按 ID 列出的对象'),{at:kind});
    for(const [id,file] of Object.entries(entries))atField(kind+'.'+id,()=>{
      const value=load(id,file),index=rows.findIndex(r=>r.id===id);
      if(index<0)rows.push(value);else rows[index]=value;
    });
  }
}

function asFilm(input){
  if(input?.format===sceneFormat)return checkFilm(input);
  if(input?.format==='svg-live2d.studio')return checkFilm(newFilm(input));
  throw Error('请指定分场或角色工程');
}

const projectFiles=['model','instance'];
function destinations(args){
  const output=args[0]?.startsWith('--')?undefined:args.shift();
  const files=output?{file:output}:{};
  let baseline;
  for(let i=0;i<args.length;i+=2){
    const opt=args[i],key=opt.slice(2),name=args[i+1];
    if(opt==='--patch'&&!baseline&&name&&!name.startsWith('-')){baseline=name;continue;}
    if(!['--html','--wav','--sheet','--model','--instance'].includes(opt)||files[key]||!name||name.startsWith('--'))throw Error(scenePlanHelp.usage);
    if(opt==='--sheet'&&!name.toLowerCase().endsWith('.png'))throw Error('--sheet 需要 PNG 文件名');
    if(projectFiles.includes(key)&&!name.toLowerCase().endsWith('.json'))throw Error(opt+' 需要角色工程 JSON 文件名');
    files[key]=name;
  }
  const names=Object.values(files);
  for(const [i,name] of names.entries()){
    if(fs.existsSync(name))throw Error('目标已存在，请另存 '+name);
    if(names.slice(0,i).some(previous=>path.relative(previous,name)===''))throw Error('影片、角色、HTML、WAV 和 PNG 需要不同的输出文件');
  }
  return {files,baseline};
}

function save(film,outputs,pcm,proof,projects){
  const {file,html,wav,sheet}=outputs;
  const created=[];
  try{
    if(file){createFile(file,JSON.stringify(film));created.push(file);}
    for(const key of projectFiles)if(outputs[key]){
      createFile(outputs[key],JSON.stringify(projects[key]));created.push(outputs[key]);
    }
    if(wav){createFile(wav,pcm);created.push(wav);}
    if(sheet){createFile(sheet,proof);created.push(sheet);}
    if(html)exportScene(film,html);
  }catch(error){
    for(const name of created)fs.unlinkSync(name);
    throw error;
  }
}

export function scenePlan(file,...args){
  if(!file)throw Error(scenePlanHelp.usage);
  const {files:outputs,baseline}=destinations(args);
  const base=file==='-'?process.cwd():path.dirname(path.resolve(file));
  const resolve=name=>{
    if(typeof name!=='string'||!name.trim())throw Error('需要本机文件路径');
    return path.resolve(base,name);
  };
  const input=read(file==='-'?0:file);
  const existing=input?.format?asFilm(input):input?.source===undefined?null:atField('source',()=>asFilm(read(resolve(input.source))));
  const projects=new Map(),forks=[],revisions=[];
  const replaced=existing&&input.models&&!input.format?
    existing.models.filter(r=>Object.hasOwn(input.models,r.id)).map(r=>r.id):[];
  const change=(film,shot,actor,spec)=>{
    const id=film.shots[shot].actors[actor].model;
    if(replaced.includes(id))throw Error('models.'+id+' 会替换全部引用，单次返修请省略这项');
    const key=spec.instance===undefined?'resume':'instance';
    const previous=spec[key]===undefined?projects.get(id):atField(key,()=>read(resolve(spec[key])));
    const {project,info}=editActor(film,shot,actor,spec,previous);
    projects.set(info.model,project);
    if(info.model===info.from)revisions.push(info);
    else forks.push(info);
  };
  const film=input?.format?existing:composeScene(input,existing,(f,p)=>assets(f,p,resolve),change);
  const focus=input?.format?undefined:input.focus;
  const audio=focus?.cue!==undefined||focus?.mix!==undefined;
  if(outputs.wav&&focus!==undefined&&!audio)throw Error('--wav 请指定 focus.cue、focus.mix 或省略 focus');
  const mix=audio||outputs.wav?atField('focus',()=>reviewSceneMix(film,focus??{mix:true},!!outputs.wav)):null;
  const summary=mix||baseline&&focus===undefined?sceneSummary(film):sceneBrief(film,focus);
  if(mix)summary.focus=mix.focus;
  if(baseline)summary.patch=atField('--patch',()=>scenePatch(checkFilm(read(baseline)),film));
  for(const [kind,rows] of Object.entries({fork:forks,revision:revisions})){
    if(rows.length)summary[kind+'s']=rows.slice(0,4);
    if(rows.length>4)summary[kind+'Count']=rows.length;
  }
  const selected={};
  if(outputs.model)selected.model=atField('--model',()=>{
    // A screen point can cover several actors. Only a single edited model is unambiguous.
    if(focus?.pick&&projects.size===1)return projects.values().next().value;
    if(focus?.actor===undefined||summary.focus?.model===undefined)
      throw Error('请用 focus:{shot,actor} 指定一个演员');
    const id=summary.focus.model;
    return projects.get(id)??actorProject(film,id).model;
  });
  if(outputs.instance)selected.instance=atField('--instance',()=>instanceProject(film,summary.focus));
  const complete=()=>finish(film,focus,summary,outputs,mix?.pcm,selected);
  if(!focus?.pick?.hit)return complete();
  return import('./scene-pick-hits.mjs').then(({scenePickHits})=>{
    summary.focus=scenePickHits(film,summary.focus);
    return complete();
  });
}

function finish(film,focus,summary,outputs,pcm,selected){
  let proof;
  if(outputs.sheet)summary.sheetFrames=atField('focus',()=>shotProofFrames(film,focus,summary.focus));
  const impact=focus?.pick?.impact;
  if(outputs.sheet||impact){
    const result=atField(impact?'focus.pick.impact':'--sheet',()=>sceneProof(film,summary.sheetFrames,impact?summary.focus:null));
    proof=result.sheet;
    if(impact)summary.focus=result.focus;
  }
  if(focus?.pick?.detail==='table')summary.focus=scenePickTable(summary.focus);
  save(film,outputs,pcm,proof,selected);
  return {...summary,...outputs};
}
