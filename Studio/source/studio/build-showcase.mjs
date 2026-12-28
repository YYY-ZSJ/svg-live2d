import fs from 'node:fs';
import path from 'node:path';
import {browserImports,home,pack,exportSdk} from './storage.mjs';
import {openAtlas} from './atlas-reader.mjs';
import {runtimeModel} from './web-runtime.mjs';
import {scriptJson} from './release-document.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {library} from './showcase-library.mjs';
import {exportPsdEditor} from './psd-editor.mjs';
import {exportStream} from './stream-export.mjs';
import {exportScene} from './scene-export.mjs';
import {captionSpans,subtitleFile} from './scene-captions.mjs';
import {downloadScript} from './pack-downloads.mjs';
import {newFilm} from './scene-model.mjs';

const args=process.argv.slice(2);
const [out,assets,...rest]=args.filter(a=>a!=='--workshop');
if(rest.length||args.some(a=>a.startsWith('--')&&a!=='--workshop'))throw Error('用法为 目标目录 [素材目录] [--workshop]');
if(!out)throw Error('请指定全新输出目录，示例资源目录可省略');
const source=name=>assets&&fs.existsSync(path.join(assets,name))?path.join(assets,name):null;
const data=name=>source(name)?fs.readFileSync(source(name)):null;
const json=name=>source(name)?JSON.parse(data(name).toString('utf8').replace(/^\uFEFF/,'')):null;
const read=name=>fs.readFileSync(path.join(home,name),'utf8');
const write=(name,content)=>fs.writeFileSync(path.join(out,name),content,{flag:'wx'});
const copy=(name,to=name)=>fs.copyFileSync(source(name),path.join(out,to),fs.constants.COPYFILE_EXCL);
const models=library({wav:data('voice.wav'),head:json('lantern.svgrig.json'),foot:json('step.svgrig.json')});
const actor=id=>models.find(m=>m.id===id).model;
const phaser=!!source('phaser.min.js');
if(phaser&&!source('phaser-license.md'))throw Error('请同时提供 Phaser 许可说明');
fs.mkdirSync(out);

async function demo(id,model,sdk){
  const page=read('example-'+id+'.html'),scripts=id==='game'?[...sdk,'example-game-controls.mjs']:sdk;
  const zip=page.includes('__ATLAS__')?data(id+'.atlas.zip'):null;
  if(zip){
    const atlas=await openAtlas(new Blob([zip]));
    if(await (await atlas.read('model.json')).text()!==JSON.stringify(runtimeModel(model)))
      throw Error('示例和图集内模型不一致，请用本次工程重建 '+id+'.atlas.zip');
    write(id+'/'+id+'.atlas.zip',zip);
  }
  write(id+'/demo.html',page.replace('__MODEL__',()=>scriptJson(runtimeModel(model)))
    .replace('__IMPORTS__',()=>browserImports(...scripts)).replace('__ATLAS__',()=>zip?.toString('base64')??''));
  return !!zip;
}

async function build({model,starter,extra,sdk,...info}){
  const {id}=info,folder=path.join(out,id);
  documentSession(model);
  if(sdk){
    exportSdk(model,folder,sdk);
    info.sdk=true;
    if(id==='game'&&!phaser){
      delete info.demo;
      info.detail='在播放选项中组合披风与武器。试着在剑尖命中前触发受击动作。';
    }else info.atlas=await demo(id,model,sdk);
    write(id+'/player.html',pack(model,'player'));
  }else fs.mkdirSync(folder);
  write(id+'/project.svgrig.json',JSON.stringify(model));
  write(id+'/editor.html',pack(model,'editor'));
  write(id+'/release.html',pack(model,'release'));
  if(starter){
    documentSession(starter);info.starter=true;
    write(id+'/start.html',pack(starter,'editor'));
    write(id+'/start.svgrig.json',JSON.stringify(starter));
  }
  if(extra){info.extra=extra.slice(0,2);write(id+'/'+extra[0],extra[2]);}
  const preview=runtimeModel(model);
  // The index runs silent SVG previews. Standalone pages retain every audio resource.
  if(preview.resources)preview.resources=Object.fromEntries(Object.entries(preview.resources).filter(([,v])=>!v.mime?.startsWith('audio/')));
  return {...info,model:preview};
}

function tools(){
  const psd=!!source('psd'),psdPair=psd&&!!source('base.psd')&&!!source('new.psd');
  write('start.html',pack(blankProject('新工程',1280,720),'editor'));
  if(psd)exportPsdEditor(path.join(out,'psd.html'),source('psd'));
  if(psdPair)for(const file of ['base.psd','new.psd'])copy(file);
  const stream=exportStream(actor('lantern'),path.join(out,'stream.html'),source('vision'));
  const film=json('film.scene.json')??newFilm(actor('game'));
  fs.mkdirSync(path.join(out,'scene'));
  const {frames,fps,shots}=exportScene(film,path.join(out,'scene/index.html'));
  write('scene/film.scene.json',JSON.stringify(film));
  const files=[];
  if(source('film.scene.json')){
    for(const ext of ['mp4','webm','mov'])if(source('film.'+ext)){
      copy('film.'+ext,'scene/film.'+ext);files.push(ext);
    }
    if(captionSpans(film).length)for(const ext of ['srt','vtt']){
      write('scene/film.'+ext,subtitleFile(film,ext));files.push(ext);
    }
  }
  return {psd,psdPair,camera:stream.cameraBundled,film:{title:film.title,frames,fps,shots,files}};
}

const cards=[];
for(const entry of models)cards.push(await build(entry));
if(phaser)for(const file of ['phaser.min.js','phaser-license.md'])copy(file,'game/'+file);
const extras=tools();
if(args.includes('--workshop')){
  const {buildWorkshop}=await import('./build-workshop.mjs');
  extras.exercises=buildWorkshop(out,assets);
}
const downloads=['scene/film.scene.json'];
for(const card of cards){
  downloads.push(card.id+'/project.svgrig.json');
  if(card.starter)downloads.push(card.id+'/start.svgrig.json');
  if(card.extra)downloads.push(card.id+'/'+card.extra[0]);
}
for(const ext of extras.film.files)if(['srt','vtt'].includes(ext))downloads.push('scene/film.'+ext);
write('index.html',read('showcase.html').replace('/*__STYLE__*/',()=>read('showcase.css'))
  .replace('__DOWNLOADS__',()=>downloadScript(out,downloads))
  .replace('__LIBRARY__',()=>scriptJson({cards,...extras})).replace('__IMPORTS__',()=>browserImports('showcase-page.mjs')));
fs.copyFileSync(path.join(home,'..','LICENSE'),path.join(out,'LICENSE'));
for(const name of fs.readdirSync(home))if(name.endsWith('.md')&&name!=='研发进度.md')write(name,read(name));
fs.cpSync(path.join(home,'roadmap-evidence'),path.join(out,'roadmap-evidence'),{recursive:true});
console.log(JSON.stringify({lessons:cards.length,starters:cards.filter(c=>c.starter).length,phaser,...extras}));
