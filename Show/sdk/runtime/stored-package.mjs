import {crc32} from './crc32.mjs';

// Direct, lazy access to the uncompressed ZIPs emitted by sequenceZip.
// No archive paths are passed to the filesystem or treated as URLs.
export async function storedPackage(blob){
  const files=new Map(),decoder=new TextDecoder('utf-8',{fatal:true});
  const invalid=()=>{throw Error('请使用 Studio 直接导出的未重压缩 ZIP');};
  const view=async (offset,length)=>new DataView(await blob.slice(offset,offset+length).arrayBuffer());
  if(!(blob instanceof Blob)||blob.size<22)invalid();
  const end=await view(blob.size-22,22),count=end.getUint16(10,true);
  const offset=end.getUint32(16,true),length=end.getUint32(12,true);
  if(end.getUint32(0,true)!==0x06054b50||offset+length!==blob.size-22||!count||length>count*512)invalid();
  const directory=await view(offset,length);
  let p=0;
  for(let i=0;i<count;i++){
    if(p+46>length||directory.getUint32(p,true)!==0x02014b50||directory.getUint16(p+10,true)!==0)invalid();
    const size=directory.getUint32(p+24,true),crc=directory.getUint32(p+16,true);
    const label=directory.getUint16(p+28,true),start=directory.getUint32(p+42,true)+30+label;
    if(!label||start+size>offset||p+46+label>length)invalid();
    const name=decoder.decode(new Uint8Array(directory.buffer,p+46,label));
    if(files.has(name))invalid();
    files.set(name,{start,size,crc});
    p+=46+label;
  }
  if(p!==length)invalid();
  return async name=>{
    const entry=files.get(name);
    if(!entry)throw Error('包内缺少 '+name);
    const file=blob.slice(entry.start,entry.start+entry.size);
    if(crc32(new Uint8Array(await file.arrayBuffer()))!==entry.crc)throw Error('ZIP 条目校验失败 '+name);
    return file;
  };
}
