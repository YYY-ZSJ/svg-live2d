// Reuse the editor's exact film, range, sample and subtitle calculations offscreen.
import fs from 'node:fs';
import path from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {checkFilm,totalFrames} from './scene-model.mjs';
import {scenePackage,frameRows} from './scene-package.mjs';
import {exportScene} from './scene-export.mjs';
import {scenePatch} from './scene-patch.mjs';

function checkRanges(parts,ranges){
  if(!ranges.length)throw Error('两版没有需要接回的帧段');
  const intervals=[];
  for(const {start,end} of parts){
    const last=intervals.at(-1);
    if(last&&start<last.end)throw Error('补片区间重叠或重复');
    if(last&&start===last.end)last.end=end;
    else intervals.push({start,end});
  }
  for(const {start,end} of ranges){
    if(!intervals.some(p=>p.start<=start&&p.end>=end))throw Error('补片未覆盖修订区间 ['+start+','+end+')');
  }
}

function prepare(){
  const [oldFile,newFile,folder,limit]=process.argv.slice(2);
  const [base,...parts]=JSON.parse(fs.readFileSync(0,'utf8'));
  const read=file=>checkFilm(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  const before=read(oldFile),after=read(newFile),count=totalFrames(after),plan=scenePatch(before,after);
  if(plan.replace)throw Error('切点、帧率、叠长或画幅变化，需要重出整片');
  const {transparent,supersample=1}=base;
  if(!same(base,scenePackage(before,0,count,transparent,supersample).manifest))
    throw Error('原包应为匹配旧工程的完整分场包');
  for(const part of parts){
    if(!same(part,scenePackage(after,part.start,part.end,transparent,supersample).manifest))
      throw Error('补片的画幅、帧率、采样、透明度或索引与整片不匹配');
  }
  checkRanges(parts,plan.ranges);
  exportScene(before,path.join(folder,'before.html'));
  exportScene(after,path.join(folder,'after.html'));
  const size=Number(limit);
  if(!Number.isSafeInteger(size)||size<1)throw Error('帧索引分页大小无效');
  const file=fs.openSync(path.join(folder,'pages.jsonl'),'wx');
  try{
    for(let first=0;first<count;first+=size){
      const rows=frameRows(after,0,first,Math.min(first+size,count));
      fs.writeFileSync(file,JSON.stringify(rows)+'\n');
    }
  }finally{fs.closeSync(file);}
  return scenePackage(after,0,count,transparent,supersample);
}

try{process.stdout.write(JSON.stringify(prepare()));}
catch(error){console.error(error.message);process.exitCode=1;}
