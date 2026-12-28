const directions=['左上','上','右上','左','正面','右','左下','下','右下'];
const unit=n=>Math.max(-1,Math.min(1,n));

export function facePad(pad,sample){
  const cursor=document.createElement('span');
  cursor.setAttribute('aria-hidden','true');
  const buttons=[];
  let position=[0,0],drag=null;
  function set(x,y){
    position=[x,y];
    cursor.style.left=((x+1.5)*100/3)+'%';cursor.style.top=((y+1.5)*100/3)+'%';
    for(const [i,b] of buttons.entries())
      b.setAttribute('aria-pressed',i%3-1===x&&Math.floor(i/3)-1===y);
  }
  directions.forEach((name,i)=>{
    const button=document.createElement('button');
    button.textContent=name;button.type='button';
    button.onclick=()=>{set(i%3-1,Math.floor(i/3)-1);sample(false);};
    buttons.push(button);pad.append(button);
  });
  pad.append(cursor);set(0,0);
  function move(e,quick){
    const rect=pad.getBoundingClientRect();
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
    drag.moved=true;
    set(unit(3*(e.clientX-rect.left)/rect.width-1.5),unit(3*(e.clientY-rect.top)/rect.height-1.5));
    sample(quick);
  }
  pad.onpointerdown=e=>{
    if(drag||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,origin:position,button:e.target.closest('button')};
    pad.setPointerCapture(e.pointerId);
  };
  pad.onpointermove=e=>{
    if(e.pointerId!==drag?.id||!(e.buttons&1))return;
    move(e,true);
  };
  pad.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    move(e,false);
    const tap=!drag.moved&&drag.button;
    drag=null;
    if(tap)tap.click();
  };
  pad.onlostpointercapture=pad.onpointercancel=e=>{
    if(drag?.id!==e.pointerId)return;
    set(...drag.origin);drag=null;sample(false);
  };
  function point(axes,settings){
    const limits=[settings.horizontal,settings.vertical];
    return axes.map(({keys},i)=>{
      const t=position[i]*Math.sign(limits[i]);
      if(t===0)return keys[1];
      const end=t>0?keys[2]:keys[0];
      return Math.abs(t)===1?end:keys[1]+(end-keys[1])*Math.abs(t);
    });
  }
  return {point,get snapped(){return position.every(Number.isInteger);}};
}
