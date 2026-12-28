import fs from 'node:fs';
import path from 'node:path';
import {validateView} from './project-settings.mjs';
import {downloadScript} from './pack-downloads.mjs';
import {home,browserImports} from './storage.mjs';
import {scriptJson} from './release-document.mjs';
import {cueFrame,filmClock,filmPoster} from './film-clock.mjs';

const output=path.resolve(process.argv[2]);
const root=fs.realpathSync(path.dirname(output));
const config=JSON.parse(fs.readFileSync(0,'utf8'));
const ids=new Set();

function text(s){
  if(typeof s!=='string'||!s.trim())throw Error('需要非空文字');
  return s.trim();
}

function local(link){
  const [file]=text(link).split('#');
  if(/[\\:%?]/.test(file)||file.split('/').some(s=>['','.','..'].includes(s)))
    throw Error('仅支持发行目录内的相对文件 '+link);
  const real=fs.realpathSync(path.join(root,file));
  if(!real.startsWith(root+path.sep)||!fs.statSync(real).isFile())throw Error('缺少本地文件 '+file);
  return link;
}

function links(items=[]){
  return items.map(([name,target])=>[text(name),local(target)]);
}

function prepare(item){
  const {id,title,video,editor,project,player,markers=[],cover=0}=item;
  if(!/^[a-z0-9][a-z0-9_-]*$/i.test(text(id))||ids.has(id.toLowerCase()))
    throw Error('作品 ID 无效或重复');
  ids.add(id.toLowerCase());
  const file=path.join(root,local(video));
  const model=JSON.parse(fs.readFileSync(path.join(root,local(project)),'utf8').replace(/^\uFEFF/,''));
  const clock=filmClock(file,model,item.fps);
  if(item.view!==undefined){
    if(clock.byFrame)throw Error('分场影片由镜头决定画幅，不接受 view');
    clock.view=validateView(item.view);
  }
  const cues=markers.map(([t,label])=>[cueFrame(clock,t),text(label)]);
  return {id,title:text(title),note:item.note||'',credit:item.credit||'',category:item.category||'',
    video,editor:local(editor),project,player:player&&local(player),links:links(item.links),
    poster:'posters/'+id+'.jpg',cover:cueFrame(clock,cover),cues,...clock};
}

const title=text(config.title),nav=links(config.links),cli=config.cli&&local(config.cli);
const films=config.films.map(item=>{
  try{return prepare(item);}
  catch(e){throw Error((item?.id??'影片')+' · '+item?.video+' · '+e.message);}
});
if(!films.length)throw Error('放映页至少需要一部影片');
const template=name=>fs.readFileSync(path.join(home,'films.'+name),'utf8');
const parts={CSS:template('css'),DOWNLOAD:downloadScript(root,[...new Set(films.map(f=>f.project))]),
  IMPORTS:browserImports('film-library.mjs'),FILMS:scriptJson({title,nav,films,cli})};
const page=template('html').replace(/__(CSS|DOWNLOAD|IMPORTS|FILMS)__/g,(_,key)=>parts[key]);
if(fs.existsSync(output))throw Error('已有放映页 '+output);
fs.mkdirSync(path.join(root,'posters'),{recursive:true});
for(const film of films){
  const bytes=filmPoster(path.join(root,film.video),film.cover);
  if(!bytes.length)throw Error('取不到封面 '+film.id);
  fs.writeFileSync(path.join(root,film.poster),bytes,{flag:'wx'});
}
fs.writeFileSync(output,page,{flag:'wx'});
process.stdout.write(JSON.stringify(films));
