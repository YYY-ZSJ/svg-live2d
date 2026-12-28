// Apply two independent departures from the same centre. Never extrapolate unfilled axes.
function composite(a,b,center){
  const sum=(x,y,z,rest=0)=>(x??rest)+(y??rest)-(z??rest);
  const pair=(x,y,z,rest)=>[0,1].map(i=>sum(x?.[i],y?.[i],z?.[i],rest));
  const value={};
  for(const name of new Set([...Object.keys(a),...Object.keys(b),...Object.keys(center)])){
    const x=a[name],y=b[name],z=center[name];
    switch(name){
      case 'offsets':value.offsets=(x??y??z).map((_,i)=>pair(x?.[i],y?.[i],z?.[i]));break;
      case 'move':case 'scale':value[name]=pair(x,y,z,name==='scale'?1:0);break;
      case 'visible':value.visible=sum(Number(x??true),Number(y??true),Number(z??true))>=.5;break;
      case 'opacity':value.opacity=Math.min(1,Math.max(0,sum(x,y,z,1)));break;
      case 'angle':value.angle=sum(x,y,z);break;
    }
  }
  return value;
}

export function generateCorners(form,{refresh=false,lock,unlock}={}){
  if(form.axes.length!==2||!form.axes.every(a=>a.keys.length===3))throw Error(form.id+' 需要 3 × 3 双轴格点');
  const [[x0,x,x1],[y0,y,y1]]=form.axes.map(a=>a.keys);
  const keys=new Map(form.keys.map(k=>[k.at.join(','),k]));
  const read=(i,j)=>{
    const entry=keys.get([i,j].join(','));
    if(!entry)throw Error(form.id+' 缺少中心或轴向格点 '+[i,j]);
    return entry.value;
  };
  const center=read(x,y);
  for(const i of [x0,x1])for(const j of [y0,y1]){
    const a=read(i,y),b=read(x,j),at=[i,j],key=at.join(','),old=keys.get(key);
    const locked=lock?.some(p=>p.join(',')===key)||!!old?.locked&&!unlock?.some(p=>p.join(',')===key);
    const next=!old||refresh&&old.generated&&!locked?{at,value:composite(a,b,center),generated:true}:old;
    if(locked!==!!next.locked)keys.set(key,{...next,locked});
    else keys.set(key,next);
  }
  return {...form,keys:[...keys.values()]};
}
