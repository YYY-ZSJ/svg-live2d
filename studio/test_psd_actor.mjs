// All bitmaps use the entire canvas. The eyes have no names and the arms share a label.
export function makeActor(update){
  const width=464,height=430;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  const charcoal='#202a3c',skin='#f4bb87',coat='#267c83',white='#fffaf1';
  function plane(id,draw,name='图层 1'){
    c.clearRect(0,0,width,height);
    c.save();
    if(id!==1)c.translate(72,0);
    draw();
    c.restore();
    return {id,name,left:0,top:0,imageData:c.getImageData(0,0,width,height)};
  }
  function oval(x,y,w,h,fill,stroke=charcoal){
    c.beginPath();c.ellipse(x,y,w,h,0,0,2*Math.PI);
    c.fillStyle=fill;c.fill();
    if(stroke){c.lineWidth=3;c.strokeStyle=stroke;c.stroke();}
  }
  function arc(d,stroke,size){
    c.lineCap='round';c.lineJoin='round';c.lineWidth=size;c.strokeStyle=stroke;c.stroke(new Path2D(d));
  }
  function solid(d,fill){
    const path=new Path2D(d);
    c.fillStyle=fill;c.fill(path);arc(d,charcoal,3);
  }
  function sleeve(left){
    const d=left?'M87 231 Q64 272 54 342':'M233 231 Q256 272 266 342';
    arc(d,charcoal,44);arc(d,left&&update?'#b04830':coat,38);
  }
  const background=plane(1,()=>{c.fillStyle='#eff2eb';c.fillRect(0,0,width,height);});
  const arms={id:20,name:'图层 1',children:[
    plane(update?75:25,()=>sleeve(true)),plane(26,()=>oval(51,364,17,24,skin)),
    plane(27,()=>sleeve(false)),plane(28,()=>oval(269,364,17,24,skin))
  ]};
  const jacket=plane(10,()=>{
    solid('M129 169 L191 169 L195 218 L125 218 Z',skin);
    solid('M87 217 Q112 198 127 198 L160 241 L193 198 Q223 206 233 217 L247 417 L73 417 Z',coat);
    solid('M127 193 L160 241 L193 193 L205 207 L185 249 L160 241 L135 249 L115 207 Z',white);
    arc('M160 242 V415',charcoal,2);
    for(const y of [273,306,339,372])oval(169,y,3,3,white,null);
  });
  const face=plane(30,()=>{
    oval(160,103,76,86,'#593329');
    for(const x of [93,227])oval(x,123,11,16,skin);
    oval(160,113,64,75,skin);
    solid('M95 109 C82 28 136 17 165 17 C224 17 241 61 225 109 L209 66 Q164 94 124 77 L112 103 Z','#593329');
    arc('M144 145 Q160 157 176 145',charcoal,3);
  });
  function eye(id,x){return plane(id,()=>{
    oval(x,115,6,9,update&&id===32?'#206698':charcoal,null);
    oval(x-1,111,2,2,white,null);
  },'');}
  const badge=plane(55,()=>oval(202,281,12,12,'#ecbb45'));
  const children=[background,arms,jacket,face,eye(31,134),eye(32,186),update?badge:{...badge,id:54,hidden:true}];
  const bytes=agPsd.writePsd({width,height,children},{trimImageData:false});
  let binary='';
  for(const b of new Uint8Array(bytes))binary+=String.fromCharCode(b);
  return btoa(binary);
}
