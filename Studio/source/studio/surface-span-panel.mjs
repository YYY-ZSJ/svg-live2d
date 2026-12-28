import {sourceFingerprint} from './source-identity.mjs';
import {restImage} from './structure-rest-image.mjs';
import {element} from './svg-dom.mjs';

const roles=['前件','第一端','第二端'],colours=['#e55937','#1777b6','#8e51bf'];
const outcome={'existing-paint':'现有绘片贯通','transparent-opening':'透明区域贯通','different-visible-sources':'端点来源不同','unresolved':'连接待定'};

export function mountSurfaceSpanPanel({host,model,select,dispatch,service,notify}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>在原画上点三处核对连接</summary><label>已存核对<select data-s="records"></select></label>'+
    '<label>放置位置<select data-s="role"></select></label><label>原画坐标 X、Y<input data-s="point"></label><button data-s="place">放置此点</button>'+
    '<label>查看范围<select data-s="zoom"><option value="1">全画幅</option><option value="2">前件周围 2×</option><option value="4">前件周围 4×</option><option value="8">前件周围 8×</option></select></label>'+
    '<label>测量长边像素<input data-s="size" type="number" min="128" max="1536" value="640"></label>'+
    '<button data-s="measure">核对三处原画</button><output data-s="info" aria-live="polite"></output>'+
    '<button data-s="select">选中核实贯通的源绘片</button><label>局部判断<select data-s="decision"><option value="reviewed">已核对</option><option value="uncertain">待定</option><option value="rejected">驳回</option></select></label>'+
    '<label>判断依据<input data-s="note"></label><button data-s="save">保存局部判断</button> <button data-s="remove">移除此记录</button>';
  host.append(panel);
  const el=k=>panel.querySelector('[data-s="'+k+'"]');
  el('role').replaceChildren(...roles.map((s,i)=>new Option(s,String(i))));
  const svg=element('svg',{width:'100%',height:224,'aria-label':'在原画中依次点前件和两侧可见端点'});
  const art=element('image',{preserveAspectRatio:'none'}),overlay=element('g',{'pointer-events':'none'});
  svg.style.cursor='crosshair';svg.append(art,overlay);el('role').closest('label').after(svg);
  let points=[null,null,null],value=null,record='',serial=0,busy=false,revision=-1,lastDoc=null,fp='';
  const rows=()=>model().structure?.spanReviews??[];
  function chosenRole(){el('point').value=points[Number(el('role').value)]?.map(n=>+n.toFixed(4)).join(', ')??'';}
  function draw(){
    const view=model().view,[x,y,w,h]=view,k=points[0]?Number(el('zoom').value):1,[cx,cy]=points[0]??[x+w/2,y+h/2];
    const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
    svg.setAttribute('viewBox',[clamp(cx-w/(2*k),x,x+w-w/k),clamp(cy-h/(2*k),y,y+h-h/k),w/k,h/k].join(' '));
    overlay.replaceChildren();
    const current=value?.sourceFingerprint===fp;
    if(current&&value.nativePixelRoute)overlay.append(element('polyline',{points:value.nativePixelRoute.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#009352','stroke-width':2,'vector-effect':'non-scaling-stroke'}));
    points.forEach((p,i)=>{if(p)overlay.append(element('circle',{cx:p[0],cy:p[1],r:Math.max(w,h)*.009/k,fill:'none',stroke:colours[i],'stroke-width':2,'vector-effect':'non-scaling-stroke'}));});
    el('info').textContent=busy?'正在原稿上移开前件并测量…':value?(current?
      outcome[value.status]+'。'+value.reason+'。'+value.samples.map((s,i)=>roles[i]+' '+(s.target??(s.alpha===0?'透明':'归属待定'))).join(' / ')+
      (value.nativePixelRoute?'；已测贯通 '+value.nativePixelRoute.lengthPx.toFixed(2)+' px。':'。'):'原稿已变化，请重新测量这三个点。'):'在前件内点一次，再点它两侧的可见线条或色片。';
    el('measure').disabled=busy||document.body.dataset.live!=='true'||points.some(p=>!p);
    el('select').disabled=!(current&&value.status==='existing-paint');
    el('save').disabled=!current||busy;el('remove').disabled=!record;
  }
  function load(id){
    serial++;busy=false;record=id;
    const row=rows().find(r=>r.id===id);
    value=row?.observation??null;points=value?value.samples.map(s=>s.point):[null,null,null];
    el('role').value='0';el('zoom').value=value?'4':'1';el('decision').value=row?.decision??'reviewed';el('note').value=row?.note??'';
    if(value)el('size').value=String(Math.max(...value.pixelSize));
    chosenRole();draw();
  }
  function refresh(){
    if(!panel.open)return;
    const m=model();
    if(revision!==m.revision||m!==lastDoc){
      const newFp=sourceFingerprint(m);
      if(fp!==newFp){
        const [x,y,width,height]=m.view;for(const [name,n] of Object.entries({x,y,width,height}))art.setAttribute(name,n);
        art.setAttribute('href',restImage(m));
      }
      fp=newFp;lastDoc=m;revision=m.revision;
      const list=rows();
      el('records').replaceChildren(new Option('新的局部核对',''),...list.map(r=>new Option(outcome[r.observation.status]+' · '+r.note,r.id)));
      if(record&&!list.some(r=>r.id===record))load('');
      else if(!value&&points.every(p=>!p)&&list.length)load(list.at(-1).id);
      el('records').value=record;
    }
    draw();
  }
  function place(p){
    const [x,y,w,h]=model().view;
    if(p.length!==2||!p.every(Number.isFinite)||p[0]<x||p[1]<y||p[0]>=x+w||p[1]>=y+h){notify('请输入画幅内的两个 SVG 坐标');return;}
    serial++;busy=false;record='';el('records').value='';value=null;
    const i=Number(el('role').value);points[i]=p;
    if(i===0&&el('zoom').value==='1')el('zoom').value='4';
    const next=points.findIndex(v=>!v);if(next>=0)el('role').value=String(next);
    chosenRole();draw();
  }
  svg.onclick=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());place([p.x,p.y]);};
  el('role').onchange=chosenRole;el('zoom').onchange=draw;el('records').onchange=e=>load(e.target.value);
  el('place').onclick=()=>place(el('point').value.trim().split(/[\s,，]+/).map(Number));
  el('point').onkeydown=e=>{if(e.key==='Enter')el('place').click();};
  el('measure').onclick=async()=>{
    const stamp=++serial,at=model().revision;
    busy=true;draw();
    try{
      const result=await service({op:'structure.surfaceSpan',points,pixelSize:el('size').valueAsNumber});
      if(stamp!==serial)return;
      if(model().revision!==at)throw Error('测量期间工程已变化，请重新核对');
      value=result;record='';el('records').value='';el('decision').value=value.status==='unresolved'?'uncertain':'reviewed';
    }catch(e){if(stamp===serial)notify(e.message);}finally{if(stamp===serial){busy=false;draw();}}
  };
  el('select').onclick=()=>{if(value?.sourceFingerprint===sourceFingerprint(model())&&value.status==='existing-paint')select(value.target);};
  el('save').onclick=async()=>{
    try{
      await dispatch({op:'structure.spanReview',...(record?{id:record}:{value}),decision:el('decision').value,note:el('note').value});
      const id=record||rows().at(-1)?.id;if(id){load(id);el('records').value=id;}
    }catch(e){notify(e.message);}
  };
  el('remove').onclick=async()=>{try{await dispatch({op:'structure.spanReview',id:record,remove:true});}catch(e){notify(e.message);}};
  panel.ontoggle=refresh;return refresh;
}
