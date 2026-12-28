// A small, independently specified pixel oracle. The PSD has no composite preview.
export function makePatch(gold){
  function solid(width,height,color){
    const data=new Uint8ClampedArray(width*height*4);
    for(let i=0;i<data.length;i+=4)data.set([...color,255],i);
    return {width,height,data};
  }
  const pixels=(id,name,left,top,w,h,color,extra={})=>({id,name,left,top,imageData:solid(w,h,color),...extra});
  const mask=(left,top,w,h,gray)=>({left,top,defaultColor:255,imageData:solid(w,h,[gray,gray,gray])});
  const plate=pixels(3,gold?'朱砂':'松石',40,35,100,70,gold?[201,56,36]:[14,120,126],{mask:mask(130,35,10,70,128)});
  const ribbon=pixels(4,'带',12,60,146,18,[255,178,58],{clipping:true,opacity:128/255});
  const accents={id:21,name:'组蒙版',opacity:170/255,mask:mask(165,32,20,26,0),
    children:[pixels(gold?9:8,'饰扣',151,32,34,26,[229,49,82])]};
  const hidden=pixels(6,'隐藏备用',0,0,100,110,[44,88,22],{hidden:true});
  const children=[{name:'衣片',id:1,children:[plate,ribbon]},accents,hidden];
  if(gold)children.push(pixels(10,'新增',151,88,12,12,[252,220,155]));
  const buffer=agPsd.writePsd({width:200,height:140,children});
  let binary='';
  for(const b of new Uint8Array(buffer))binary+=String.fromCharCode(b);
  return btoa(binary);
}
