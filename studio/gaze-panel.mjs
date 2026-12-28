export const gazeTravel=(width,height)=>[width,height].map(size=>+(size*.15).toFixed(2));

export function gazeCommands(parameters,eye,{x,y,blink=eye.parameter,travel}){
  if(new Set([x,y,blink]).size!==3)throw Error('请为开合与视线的两个方向指定不同参数');
  const commands=[];
  for(const [id,min] of [[x,-1],[y,-1],[blink,0]])if(!Object.hasOwn(parameters,id))commands.push({op:'param.set',id,value:{min,max:1,default:0}});
  if(blink!==eye.parameter)commands.push({op:'binding.set',kind:'eye',value:{...eye,parameter:blink}});
  commands.push({op:'binding.set',kind:'gaze',value:{surface:eye.surface,x,y,travel}});
  return commands;
}

export function mountGazePanel({host,model,svg,dispatch,notify,preview,restore}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>双眼开合与视线</summary><label>眼部表面<select data-eye></select></label><label>闭眼参数<input data-blink></label><label>横向参数<input data-x value="gazeX"></label><label>纵向参数<input data-y value="gazeY"></label><label>眼白局部最大横移<input data-dx type="number" min="0" step="any"></label><label>眼白局部最大纵移<input data-dy type="number" min="0" step="any"></label><button data-preview>预览视线绑定</button><button data-apply>绑定此眼</button><button data-reset>返回文档</button><button data-drop>解除此眼视线</button>';
  host.append(panel);const field=k=>panel.querySelector('[data-'+k+']');
  const rig=()=>model().rig,findEye=()=>rig().eyes.find(e=>e.surface===field('eye').value);
  function read(){
    const eye=findEye(),rule=rig().gazes?.find(g=>g.surface===eye?.surface);
    field('drop').disabled=!rule;field('apply').disabled=field('preview').disabled=!eye;
    if(!eye)return;
    field('blink').value=eye.parameter;
    const b=svg().getElementById(eye.aperture)?.getBBox();
    [field('dx').value,field('dy').value]=rule?.travel??gazeTravel(b.width,b.height);
    field('x').value=rule?.x??'gazeX';field('y').value=rule?.y??'gazeY';
  }
  function refresh(){
    const old=field('eye').value,eyes=rig().eyes.filter(eye=>eye.members.iris.length);
    field('eye').replaceChildren(...eyes.map(e=>new Option(e.surface,e.surface)));
    if(eyes.some(e=>e.surface===old))field('eye').value=old;read();
  }
  function command(){
    const eye=findEye();if(!eye)throw Error('请先把眼白、瞳孔与眼睑绑定到眼部表面');
    const blink=field('blink').value.trim(),x=field('x').value.trim(),y=field('y').value.trim();
    const travel=[field('dx').valueAsNumber,field('dy').valueAsNumber];
    return {op:'batch',commands:gazeCommands(rig().parameters,eye,{x,y,blink,travel})};
  }
  function action(k,fn){field(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  field('eye').onchange=read;action('preview',()=>preview(command()));action('apply',()=>dispatch(command()));
  action('reset',restore);action('drop',()=>dispatch({op:'binding.remove',kind:'gaze',id:field('eye').value}));
  refresh();return refresh;
}
