import assert from 'node:assert/strict';
import test from 'node:test';
import {writeMovie} from './export-media.mjs';

const poses=['a','a','b','b','c','a','a','d'];
const seconds=poses.map((_,i)=>.07+i/12);
const canvas=x=>({toBlob:ok=>ok(new Blob([x]))});

async function run({samples=1,direct=true,accept=true,staticSource=true,vector=true,legacyXml=false}={}){
  const clock={count:poses.length,start:.07,fps:12};
  const times=[],rasters=[],parts=[];
  function pose(t){times.push(t);return poses[times.length-1];}
  function render(source){rasters.push(source);return canvas(source);}
  const frame={width:120*samples,height:90*samples,pixels:t=>render(pose(t))};
  if(legacyXml)frame.xml=async()=>null;
  if(vector)Object.assign(frame,{xml:pose,canRepeat:()=>staticSource,rasterize:render});
  await writeMovie(frame,clock,samples,x=>x,direct,async msg=>{
    if(msg.info){
      assert.equal(msg.info.width,120);
      return accept?{repeat:true}:undefined;
    }
    parts.push(msg.repeat?'repeat':msg.image??await msg.png.text());
  });
  assert.deepEqual(times,seconds);
  return {parts,rasters};
}

test('逐刻求值，变化后立即更新，隔帧重现同一姿势不能继续沿用上次截图',async()=>{
  for(const direct of [true,false])for(const samples of [1,2,4]){
    const {parts,rasters}=await run({samples,direct});
    assert.deepEqual(parts,['a','repeat','b','repeat','c','a','repeat','d']);
    assert.deepEqual(rasters,direct&&samples===1?[]:['a','b','c','a','d']);
  }
});

test('仅提供 pixels 的自定义舞台、未确认复用的接收者和异步图像仍逐帧交付',async()=>{
  for(const spec of [{vector:false},{vector:false,legacyXml:true},{staticSource:false},{accept:false}]){
    for(const samples of [1,2,4]){
      const {parts,rasters}=await run({...spec,samples});
      assert.deepEqual(parts,poses);
      if(samples>1||spec.vector===false)assert.deepEqual(rasters,poses);
    }
  }
});

test('续跑和改一帧仍按原时钟解完整动作，只重画失配处，复用后能接相邻停帧',async()=>{
  for(const direct of [true,false])for(const samples of [1,2,4]){
    const cache=new Map(),clock={count:poses.length,start:.07,fps:12};
    async function pass(sequence){
      const rendered=[],output=[],times=[];
      const frame={
        width:96*samples,height:72*samples,
        xml:t=>{times.push(t);return sequence[times.length-1];},canRepeat:()=>true,
        rasterize:svg=>canvas(svg)
      };
      let key;
      await writeMovie(frame,clock,samples,x=>x,direct,async msg=>{
        if(msg.info)return {repeat:true,cache:true};
        if(msg.cacheKey){
          key=msg.cacheKey;
          assert.match(key,/^[a-f0-9]{64}$/);
          if(!cache.has(key))return false;
          output.push(cache.get(key));
          return true;
        }
        if(msg.repeat){output.push(output.at(-1));return;}
        const value=msg.image??await msg.png.text();
        rendered.push(value);
        output.push(value);
        cache.set(key,value);
      });
      assert.deepEqual(times,seconds);
      assert.deepEqual(output,sequence);
      return rendered;
    }
    assert.deepEqual(await pass(poses),['a','b','c','d']);
    assert.deepEqual(await pass(poses),[]);
    assert.deepEqual(await pass(poses.with(3,'edit')),['edit']);
  }
});

test('自定义画面与无法确认静态的资源不沿用磁盘缓存',async()=>{
  const clock={count:1,start:0,fps:24};
  for(const frame of [{},{xml(){},rasterize(){},canRepeat:()=>false}]){
    await assert.rejects(writeMovie(frame,clock,1,x=>x,false,()=>({repeat:true,cache:true})),/frame-cache/);
  }
});
