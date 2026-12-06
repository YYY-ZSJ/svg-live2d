// A measured silhouette is a derived display cache. Source paths and the drawing order remain authoritative.
export function clipSampleShape(clip){
  const edge=clip?.firstElementChild;
  if(clip?.localName!=='clipPath'||clip.children.length!==1||edge?.localName!=='path'||!edge.id)return null;
  const style=getComputedStyle(edge);
  for(const e of [clip,edge]){
    const s=getComputedStyle(e);
    if(e.hasAttribute('transform')||s.transform!=='none'||s.clipPath!=='none'||s.display==='none'||s.visibility!=='visible')return null;
  }
  const d=edge.getAttribute('d');
  return d?{id:edge.id,d,cssPath:style.d,rule:style.clipRule}:null;
}

export function checkCoverage(c,r){
  const size=c?.pixels;
  if(c?.schema!==1||c.rule!==r.id||c.stencil!==r.stencil||c.parent!==r.parent||!c.stencil||
    !Array.isArray(size)||size.length!==2||!size.every(n=>Number.isInteger(n)&&n>0&&n<=8192)||
    !Array.isArray(c.matrix)||c.matrix.length!==6||!c.matrix.every(Number.isFinite)||
    !/^[0-9a-f]{64}$/.test(c.sourceFingerprint??'')||typeof c.renderer!=='string'||
    !c.shape||!['id','d','cssPath','rule'].every(k=>typeof c.shape[k]==='string')||
    !['nonzero','evenodd'].includes(c.shape.rule)||!Array.isArray(c.runs)||c.runs.length>1000000)throw Error('曲线输出采样与绘序规则或像素坐标不符');
  let row=-1,right=0;
  for(const run of c.runs){
    if(!Array.isArray(run)||run.length!==4||!run.every(Number.isInteger))throw Error('曲线覆盖采样行无效');
    const [y,x,end,alpha]=run;
    if(y<0||y>=size[1]||x<0||end<=x||end>size[0]||alpha<1||alpha>255||y<row||(y===row&&x<right))throw Error('曲线覆盖采样行越界或重叠');
    row=y;right=end;
  }
}

export function matchesCoverage(c,shape,mat,frame,fingerprint,pixelRatio){
  if(!c||c.sourceFingerprint!==fingerprint||!shape||Object.keys(shape).some(k=>shape[k]!==c.shape[k]))return false;
  const box=frame.getBoundingClientRect(),dpr=pixelRatio??frame.ownerDocument.defaultView.devicePixelRatio;
  if(dpr!==1||Math.abs(box.width-c.pixels[0])>1e-6||Math.abs(box.height-c.pixels[1])>1e-6||
     [box.left,box.top].some(v=>Math.abs(v-Math.round(v))>1e-6))return false;
  return [mat.a,mat.b,mat.c,mat.d,mat.e,mat.f].every((x,i)=>Math.abs(x-c.matrix[i])<1e-6);
}

export function coveragePaths(runs){
  const paths=new Map();
  for(const [y,x,end,a] of runs){
    if(!paths.has(a))paths.set(a,[]);
    paths.get(a).push('M'+x+' '+y+'H'+end+'v1H'+x+'z');
  }
  return [...paths].map(([alpha,parts])=>[alpha/255,parts.join('')]);
}
