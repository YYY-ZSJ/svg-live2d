const word=n=>[n&255,n>>>8&255];
const chars=s=>new TextEncoder().encode(s);
const rgb=(r,g,b)=>(r<<16)|(g<<8)|b;
const bucket=(r,g,b)=>((r>>3)<<10)|((g>>3)<<5)|(b>>3);

function framePalette(rgba) {
  // Keep exact colors on flat artwork. For a larger palette start with occupied 5-bit RGB bins.
  const exact=new Set();
  for(let i=0;i<rgba.length&&exact.size<=255;i+=4)if(rgba[i+3]>=128)exact.add(rgb(rgba[i],rgba[i+1],rgba[i+2]));
  const key=exact.size<=255?rgb:bucket,counts=new Map();
  for(let i=0;i<rgba.length;i+=4)if(rgba[i+3]>=128){
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2],k=key(r,g,b),p=counts.get(k);
    if(p){p.sum[0]+=r;p.sum[1]+=g;p.sum[2]+=b;p.n++;}else counts.set(k,{k,sum:[r,g,b],n:1});
  }
  const groups=[];
  function group(items){
    const lo=[255,255,255],hi=[0,0,0];let n=0;
    for(const item of items){n+=item.n;for(let c=0;c<3;c++){const v=item.sum[c]/item.n;lo[c]=Math.min(lo[c],v);hi[c]=Math.max(hi[c],v);}}
    const ranges=hi.map((v,c)=>v-lo[c]),width=Math.max(...ranges);
    return {items,n,axis:ranges.indexOf(width),score:items.length<2?-1:width*Math.sqrt(n)};
  }
  if(counts.size<=255)for(const p of counts.values())groups.push(group([p]));
  else {
    groups.push(group([...counts.values()]));
    while(groups.length<255){
      let chosen=0;for(let i=1;i<groups.length;i++)if(groups[i].score>groups[chosen].score)chosen=i;
      const {items,n,axis}=groups[chosen];items.sort((a,b)=>a.sum[axis]/a.n-b.sum[axis]/b.n);
      let cumulative=0,j=0;while(j<items.length-1&&cumulative<n/2)cumulative+=items[j++].n;
      groups.splice(chosen,1,group(items.slice(0,j)),group(items.slice(j)));
    }
  }
  const bits=Math.max(1,Math.ceil(Math.log2(groups.length+1))),table=new Uint8Array((1<<bits)*3),lookup=new Map();
  groups.forEach(({items,n},j)=>{
    const sum=[0,0,0];for(const item of items){lookup.set(item.k,j+1);for(let k=0;k<3;k++)sum[k]+=item.sum[k];}
    table.set(sum.map(x=>Math.round(x/n)),3*(j+1));
  });
  const indices=new Uint8Array(rgba.length/4);
  for(let j=0;j<indices.length;j++){const i=j*4;if(rgba[i+3]>=128)indices[j]=lookup.get(key(rgba[i],rgba[i+1],rgba[i+2]));}
  return {bits,table,indices};
}

function lzw(indices,minimum) {
  const clear=1<<minimum,end=clear+1,dict=new Map(),bytes=[];
  let next=end+1,width=minimum+1,acc=0,used=0;
  function write(code){
    acc|=code<<used;used+=width;
    while(used>=8){bytes.push(acc&255);acc>>>=8;used-=8;}
    if(next===(1<<width)&&width<12)width++;
  }
  write(clear);let prefix=indices[0];
  for(let i=1;i<indices.length;i++){
    const value=indices[i],pair=(prefix<<8)|value,code=dict.get(pair);
    if(code!==undefined){prefix=code;continue;}
    write(prefix);
    if(next<4096)dict.set(pair,next++);
    else {write(clear);dict.clear();next=end+1;width=minimum+1;}
    prefix=value;
  }
  write(prefix);write(end);if(used)bytes.push(acc&255);
  const blocks=new Uint8Array(2+bytes.length+Math.ceil(bytes.length/255));blocks[0]=minimum;let j=1;
  for(let i=0;i<bytes.length;i+=255){const n=Math.min(255,bytes.length-i);blocks[j++]=n;blocks.set(bytes.slice(i,i+n),j);j+=n;}
  return blocks;
}

export function animatedGif(width,height,loop) {
  const parts=[chars('GIF89a'),Uint8Array.from([...word(width),...word(height),0xf0,0,0,0,0,0,0,0,0])];
  if(loop)parts.push(Uint8Array.from([0x21,0xff,11]),chars('NETSCAPE2.0'),Uint8Array.from([3,1,0,0,0]));
  return {
    add(rgba,delay){
      if(!Number.isInteger(delay)||delay<2||delay>65535)throw Error('GIF 帧间隔必须能表达为 2–65535 个百分之一秒，请调整区间或帧率');
      const {bits,table,indices}=framePalette(rgba);
      parts.push(Uint8Array.from([0x21,0xf9,4,9,...word(delay),0,0,0x2c,0,0,0,0,...word(width),...word(height),0x80|(bits-1)]),
        table,lzw(indices,Math.max(2,bits)));
    },
    finish:()=>new Blob([...parts,Uint8Array.of(0x3b)],{type:'image/gif'})
  };
}
