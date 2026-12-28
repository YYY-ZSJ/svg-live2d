const crcTable=Uint32Array.from({length:256},(_,value)=>{
  let n=value;for(let b=0;b<8;b++)n=n&1?(0xedb88320^(n>>>1)):n>>>1;return n;
});

export function crc32(...parts){
  let value=0xffffffff;
  for(const bytes of parts)for(const b of bytes)value=crcTable[(value^b)&255]^(value>>>8);
  return (value^0xffffffff)>>>0;
}
