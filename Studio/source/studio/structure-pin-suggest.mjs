// A region is half open in resting SVG user coordinates. No ID text, pose,
// labels from the author or saved axes participate in ranking.
function pixelWindow({width,height,view:[x,y,w,h]},region){
  const [l,t,r,b]=region??[x,y,x+w,y+h];
  if(![l,t,r,b].every(Number.isFinite)||l>=r||t>=b)throw Error('请拖出有宽度和高度的动作范围');
  const start=(u,a,size,count)=>Math.min(count,Math.max(0,Math.ceil((u-a)*count/size-.5)));
  const left=start(l,x,w,width),right=start(r,x,w,width),top=start(t,y,h,height),bottom=start(b,y,h,height);
  if(left>=right||top>=bottom)throw Error('动作范围里没有画幅采样点');
  return {left,right,top,bottom};
}

export function rankPaints(sample,region){
  const {width,codes,byCode}=sample,{left,right,top,bottom}=pixelWindow(sample,region);
  const counts=new Map();
  for(let i=0;i<codes.length;i++){
    const code=codes[i];
    if(!code)continue;
    let row=counts.get(code);
    if(!row){row={...byCode.get(code),inside:0,outside:0};counts.set(code,row);}
    const col=i%width;
    if(i>=top*width&&i<bottom*width&&col>=left&&col<right)row.inside++;
    else row.outside++;
  }
  const area=(right-left)*(bottom-top);
  const rows=[];
  for(const row of counts.values()){
    if(row.inside)rows.push({...row,overlap:row.inside/(area+row.outside)});
  }
  return rows.sort((a,b)=>b.overlap-a.overlap);
}

const minPixels=12,terminalFraction=.12;

function majorDirection(points){
  let sx=0,sy=0,xx=0,xy=0,yy=0;
  for(const [x,y] of points){
    sx+=x;sy+=y;xx+=x*x;xy+=x*y;yy+=y*y;
  }
  const n=points.length;
  xx-=sx*sx/n;xy-=sx*sy/n;yy-=sy*sy/n;
  const angle=.5*Math.atan2(2*xy,xx-yy);
  return {vector:[Math.cos(angle),Math.sin(angle)],upright:yy>=xx};
}

function endpoints(points,vector){
  const [u,v]=vector;
  let a=Infinity,b=-Infinity;
  for(const [x,y] of points){
    const d=u*x+v*y;a=Math.min(a,d);b=Math.max(b,d);
  }
  // Average the terminal strips instead of pinning to a single contour pixel.
  const reach=(b-a)*terminalFraction;
  function end(d){
    let sx=0,sy=0,n=0;
    for(const [x,y] of points){
      if(Math.abs(u*x+v*y-d)>reach)continue;
      sx+=x;sy+=y;n++;
    }
    return [sx/n,sy/n];
  }
  return [end(a),end(b)];
}

export function estimatePin(sample,target,{region,kind}={}){
  const {width,height,codes,byCode,view:[x,y,w,h]}=sample;
  const entry=Array.from(byCode.values()).find(e=>e.id===target);
  if(!entry)throw Error('请选择可见的单张绘片，组合可手动拖轴');
  const {left,right,top,bottom}=pixelWindow(sample,region);
  const points=[];
  for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
    if(codes[j*width+i]===entry.code)points.push([(i+.5)*w/width,(j+.5)*h/height]);
  }
  if(points.length<minPixels)throw Error('范围内的可见样本不足，请扩大范围或手动拖轴');
  const {vector,upright}=majorDirection(points);
  const hanging=kind==='hair'||kind==='strand';
  const distance=([u,v])=>hanging&&upright?v:Math.hypot(u-w/2,v-h/2);
  const [root,tip]=endpoints(points,vector).sort((a,b)=>distance(a)-distance(b));
  const world=([u,v])=>[x+u,y+v];
  return {root:world(root),tip:world(tip)};
}
