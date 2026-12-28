// 比较由同一底稿建出的两份 Studio 工程，先定位第一个不同的动作键。
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const files=process.argv.slice(2);
if(files.length!==2)throw Error('用法 node compare.mjs 展开版工程 短版工程');
const [a,b]=files.map(file=>readFileSync(file));
const tracks=bytes=>JSON.parse(bytes.toString('utf8')).animation.propertyTracks;
const original=tracks(a);
if(!a.equals(b)){
  const copy=tracks(b);
  for(const [i,t] of original.entries()){
    const found=copy[i];
    if(found?.id!==t.id)throw Error('属性轨缺失或次序不同 '+t.id);
    for(const [j,row] of t.keys.entries()){
      if(isDeepStrictEqual(row,found.keys[j]))continue;
      const frame=Math.round(row[0]*30);
      throw Error(t.target+'.'+t.channel+' 第 '+frame+' 帧键值或曲线有差异');
    }
    if(found.keys.length!==t.keys.length)throw Error('属性轨有多余键 '+t.id);
  }
  throw Error('工程字节不同，请核对底稿、历史、轨道和保存选项');
}
console.log(JSON.stringify({same:true,sha256:createHash('sha256').update(a).digest('hex'),
  tracks:original.length,keys:original.reduce((n,t)=>n+t.keys.length,0)}));
