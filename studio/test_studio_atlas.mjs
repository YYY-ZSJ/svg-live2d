import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {crc32} from './crc32.mjs';
import {sequenceZip} from './export-zip.mjs';
import {storedPackage} from './stored-package.mjs';
import {pngRgba,preparePixels} from './atlas-pixels.mjs';
import {resolutionTiers} from './export-atlas.mjs';
import {atlasFormat,atlasKey,openAtlas,selectTier,checkedLayer,decodePages,pageDigest} from './atlas-reader.mjs';

test('PNG 逐行过滤跨过 64 KiB 块仍能还原全部 RGBA 字节',async()=>{
  const width=141,height=199,data=Uint8Array.from({length:4*width*height},(_,i)=>i*(i%11));
  const blob=await pngRgba({data,width,height}),png=Buffer.from(await blob.arrayBuffer());
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  let bytes;
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i),section=png.subarray(i+4,i+n+8);
    assert.equal(crc32(section),png.readUInt32BE(i+n+8));
    if(png.toString('ascii',i+4,i+8)==='IDAT')bytes=inflateSync(section.subarray(4));
    i+=n+12;
  }
  let p=0,k=0;
  for(let y=0;y<height;y++){
    assert.equal(bytes[p++],1);
    for(let x=0;x<width*4;x++,k++)assert.equal((bytes[p++]+(x<4?0:data[k-4]))&255,data[k]);
  }
  assert.equal(await pageDigest(blob),createHash('sha256').update(png).digest('hex'));
});

test('直通透明扩色不越过相邻图块，预乘低透明度无重复舍入',()=>{
  const data=new Uint8ClampedArray(10*5*4),index=(x,y)=>4*(y*10+x);
  const colors=[[250,0,0,20],[0,250,0,112]];
  colors.forEach((color,i)=>data.set(color,index(2+5*i,2)));
  const pma=data.slice(),regions=[2,7].map(x=>({x,y:2,width:1,height:1}));
  preparePixels({data,width:10},regions,false);
  preparePixels({data:pma,width:10},regions,true);
  for(let y=0;y<5;y++)for(let x=0;x<10;x++){
    const i=index(x,y),j=x<5?0:1,alpha=x%5===2&&y===2?colors[j][3]:0;
    assert.deepEqual([...data.slice(i,i+4)],[...colors[j].slice(0,3),alpha]);
    assert.deepEqual([...pma.slice(i,i+4)],[...colors[j].slice(0,3).map(c=>Math.round(c*alpha/255)),alpha]);
  }
});

test('图集 ZIP 按需读，重复条目和校验错误拒绝',async()=>{
  const zip=sequenceZip();await zip.add('图像',new Blob(['abc']));
  const original=zip.finish(),read=await storedPackage(original);
  assert.equal(await (await read('图像')).text(),'abc');
  await assert.rejects(read('缺页'),/缺少/);
  const bytes=new Uint8Array(await original.arrayBuffer());bytes[36]^=1;
  const bad=await storedPackage(new Blob([bytes]));
  await assert.rejects(bad('图像'),/校验/);
  await zip.add('图像',new Blob(['def']));
  await assert.rejects(storedPackage(zip.finish()),/ZIP/);
  await assert.rejects(storedPackage(new Blob([bytes.slice(0,-1)])),/ZIP/);
});

test('按所需分辨率与设备上限选档，拒绝不符的源、图块、图片和路径',async()=>{
  const model={view:[0,0,640,480],rig:{},source:{svg:['svg',{}]}};
  assert.deepEqual(resolutionTiers([2,1,.5,1]),[.5,1,2]);
  for(const invalid of [[],[0],[NaN],[Infinity],[-1],null])assert.throws(()=>resolutionTiers(invalid));
  const tiers=[.5,1,2].map(scale=>({scale,pages:[{name:'images/tier-1-page-1.png',width:scale*512,height:256}],layers:[]}));
  const manifest={format:atlasFormat,version:1,sourceKey:atlasKey(model),pma:false,tiers};
  const atlas=await openAtlas(async name=>new Blob([name==='manifest.json'?JSON.stringify(manifest):'wrong']));
  assert.equal(selectTier(atlas,model,.6,1024).scale,1);
  assert.equal(selectTier(atlas,model,3,1024).scale,2);
  assert.equal(selectTier(atlas,model,2,512).scale,1);
  assert.throws(()=>selectTier(atlas,model,2,128),/设备/);
  assert.throws(()=>selectTier(atlas,{...model,rig:{order:[]}},1,2048),/不匹配/);
  const layer={target:'arm',page:0,origin:[0,0],region:{x:2,y:2,width:252,height:252}};
  assert.equal(checkedLayer(layer,'arm',tiers[0].pages),layer);
  const packed={...layer,ink:[1,2,240,252]};
  assert.equal(checkedLayer(packed,'arm',tiers[0].pages),packed);
  for(const ink of [null,[],[0,1,2],[1,2,1,2],[1,1,252,253],[1,2,8.1,4],[-1,1,7,9]])
    assert.throws(()=>checkedLayer({...layer,ink},'arm',tiers[0].pages),/着墨/);
  const geometric={target:'@mask/0',polygon:true};
  assert.equal(checkedLayer(geometric,geometric.target,[],false,true),undefined);
  assert.throws(()=>checkedLayer(geometric,geometric.target,[],false),/几何裁剪/);
  assert.equal(checkedLayer(layer,'arm',tiers[0].pages,false,true),layer);
  layer.region.x=3;
  assert.throws(()=>checkedLayer(layer,'arm',tiers[0].pages),/越界/);
  assert.throws(()=>checkedLayer(layer,'b',tiers[0].pages),/顺序/);
  await assert.rejects(decodePages(atlas,tiers[0]),/校验/);
  tiers[0].pages[0].name='../outside.png';
  await assert.rejects(decodePages(atlas,tiers[0]),/路径/);
});
