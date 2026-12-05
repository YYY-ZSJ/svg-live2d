const crcTable=Uint32Array.from({length:256},(_,value)=>{
  let n=value;for(let b=0;b<8;b++)n=n&1?(0xedb88320^(n>>>1)):n>>>1;return n;
});

function header(size,values) {
  const bytes=new Uint8Array(size),d=new DataView(bytes.buffer);
  for(const [offset,value,width] of values)if(width===2)d.setUint16(offset,value,true);else d.setUint32(offset,value,true);
  return bytes;
}

// PNG data is already compressed. Store each frame verbatim with the ordinary ZIP central directory.
export function sequenceZip(){
  const body=[],directory=[];let offset=0,centralSize=0,count=0;
  return {
    async add(name,blob){
      const label=new TextEncoder().encode(name),bytes=new Uint8Array(await blob.arrayBuffer());let crc=0xffffffff;
      for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
      const size=bytes.length,local=header(30,[[0,0x04034b50],[4,20,2],[6,0x800,2],[12,33,2],[14,crc],[18,size],[22,size],[26,label.length,2]]);
      const central=header(46,[[0,0x02014b50],[4,20,2],[6,20,2],[8,0x800,2],[14,33,2],[16,crc],[20,size],[24,size],[28,label.length,2],[42,offset]]);
      const next=offset+local.length+label.length+size;centralSize+=central.length+label.length;
      if(++count>65535||next+centralSize>0xffffffff)throw Error('PNG 序列超出普通 ZIP 上限，请分段输出');
      body.push(local,label,blob);directory.push(central,label);offset=next;
    },
    finish(){
      return new Blob([...body,...directory,header(22,[[0,0x06054b50],[8,count,2],[10,count,2],[12,centralSize],[16,offset]])],{type:'application/zip'});
    }
  };
}
