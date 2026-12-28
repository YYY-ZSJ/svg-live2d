import {mountEndpointPicker} from './hair-endpoint-panel.mjs';
import {readBase64File} from './import-browser.mjs';
import {openPinPanel} from './structure-pin-panel.mjs';
import {addReviewForm} from './structure-review-panel.mjs';
import {mountAnimeReview} from './vision-anime-panel.mjs';
import {addInkPanel} from './ink-companion-panel.mjs';
import {addRegionSkinPanel} from './skin-region-panel.mjs';
import {addStructureComparison} from './structure-compare-panel.mjs';
import {mountContinuationPanel} from './hair-continuation-panel.mjs';
import {addNativeOrderPanel} from './structure-native-order-panel.mjs';
import {mountLimbPanel} from './limb-binding-panel.mjs';
import {mountSourceSamples} from './source-sample-panel.mjs';
import {mountMotionTargets} from './motion-target-panel.mjs';
import {paintMethodField} from './paint-method-field.mjs';
import {mountPaintSuggestions} from './paint-suggestions-panel.mjs';

export function mountStructurePanel({host,model,selected,getSelection,select,dispatch,notify,preview,restore,saveAs,service}) {
  const panel=document.createElement('details');
  panel.innerHTML='<summary>结构分析与局部确认</summary><button data-pin data-keywords="换轴 换绑 改轴 转轴 支点 框选动作 估轴 自动选片 联选 多片联绑">图上选片与换轴</button><button data-scan>从 SVG 提取候选</button><button data-load>导入视觉候选</button><button data-vision>分析本图可见部件</button><input type="file" accept=".json" hidden><label>部件<select data-part></select></label><output data-evidence></output><label>归属<select data-kind></select></label><label>逻辑父部件<input data-owner placeholder="独立部件可留空"></label><label>转轴<select data-axis></select></label><label>确认依据<input data-note></label><button data-confirm>确认归属</button><button data-reject>拒绝候选</button><label>驱动参数<input data-driver value="motion"></label><button data-preview>预览绑定</button><button data-bind>应用绑定</button><button data-return>返回文档</button><label>连接候选<select data-link></select></label><button data-acceptlink>确认连接</button><button data-rejectlink>拒绝连接</button>';
  host.append(panel);
  const field=k=>panel.querySelector('[data-'+k+']'),parts=field('part'),kind=field('kind'),file=panel.querySelector('[type=file]');
  for(const k of ['skin','body','face','hair','strand','clothing','accessory','unknown','background'])kind.add(new Option(k,k));
  const list=()=>model().structure?.parts??[], item=()=>list().find(p=>p.id===parts.value);
  let comparison,native,continuation,picker,animeReview,axisPart,refreshSource,refreshTargets,refreshPaint;
  const entries=()=>model().structure?.connections??[];
  const optionId=(c,i)=>c.id??('index/'+i);
  const selectedLink=()=>entries().find((c,i)=>optionId(c,i)===field('link').value);
  function detail() {
    const p=item();
    field('evidence').textContent=p?[p.status,p.evidence.join(' · '),p.confirmation?.note].filter(Boolean).join(' · '):'尚无候选';
    const axes=field('axis'),previous=axisPart===p?.id?axes.selectedOptions[0]?.dataset.geometry:null;
    axes.replaceChildren(new Option('当前轴或范围轴',''),...(p?.anchorCandidates??[]).map((v,i)=>{
      const option=new Option(v.basis,String(i));option.dataset.geometry=JSON.stringify([v.basis,v.root,v.tip]);
      option.selected=option.dataset.geometry===previous;return option;
    }));
    axisPart=p?.id;
    if(p){kind.value=p.kind;field('owner').value=p.owner??'';}
    for(const k of ['confirm','reject','bind','preview'])field(k).disabled=!p;
    comparison?.();animeReview?.();
  }
  function refresh(){
    const id=parts.value;
    parts.replaceChildren(...list().map(p=>new Option(p.id+' · '+p.kind,p.id)));
    if(list().some(p=>p.id===id))parts.value=id;
    const links=entries(),prev=field('link').value;
    field('link').replaceChildren(...links.map((c,i)=>new Option([c.part,c.type,c.owner,c.hypothesis==='alternative'?'其他可行配对':'',c.status].filter(Boolean).join(' · '),optionId(c,i))));
    if(links.some((c,i)=>optionId(c,i)===prev))field('link').value=prev;
    field('acceptlink').disabled=field('rejectlink').disabled=!links.length;
    detail();native?.();continuation?.();picker?.();refreshReviewJoints();
  }
  function action(name,fn){field(name).onclick=async()=>{try{await fn();refresh();}catch(e){notify(e.message);}};}
  action('pin',()=>openPinPanel({model,selected:getSelection(),parameter:field('driver').value.trim()||'motion',initialKind:kind.value,
    note:field('note').value,dispatch,onSave:(id,target,key)=>{
      select(target);field('driver').value=key;control.value='rigid';refresh();parts.value=id;detail();
    }}));
  action('scan',()=>dispatch({op:'structure.analyze'}));action('load',()=>file.click());
  file.onchange=async()=>{try{if(file.files[0])await dispatch({op:'structure.import',value:JSON.parse(await file.files[0].text())});refresh();}catch(e){notify(e.message);}file.value='';};
  const vision=field('vision');vision.hidden=document.body.dataset.live!=='true';
  action('vision',async()=>{
    vision.disabled=true;notify('正在对当前工程运行视觉分析');
    try {
      const value=await service({op:'structure.vision',hairMode:field('hair-mode').value});
      await dispatch({op:'structure.import',value});
    } finally {vision.disabled=false;}
  });
  if(!vision.hidden){
    refreshSource=mountSourceSamples(panel,{model,service,select:selectPaint,dispatch,notify,openLocalSkin:id=>{selectPaint(id);openRegionSkin(id);}});
    refreshTargets=mountMotionTargets(panel,{model,service,choose:row=>{
      select(row.targets[0]);parts.value=row.part;detail();
    }});
    vision.insertAdjacentHTML('beforebegin','<label>遮挡两侧发丝配对<select data-hair-mode><option value="sampled-fraction">方向与覆盖比例</option><option value="single-interval">检查中途是否露出</option><option value="single-interval-wide">检查露出并扩大搜索距离</option></select></label>');
    vision.insertAdjacentHTML('afterend','<button data-anime>用动漫专用模型分析</button>');
    action('anime',async()=>{
      const button=field('anime');button.disabled=true;notify('正在本机测量 19 类动漫部件');
      try {
        const value=await service({op:'structure.animeVision',hairMode:field('hair-mode').value});
        await dispatch({op:'structure.import',value});
        notify('动漫模型已生成 '+value.parts.filter(p=>p.status==='candidate').length+' 个有归属依据的源件');
      }finally{button.disabled=false;}
    });
    refreshPaint=mountPaintSuggestions(panel,{model,service,dispatch,select:selectPaint,notify});
    vision.insertAdjacentHTML('afterend','<label><input type="checkbox" data-raster-fusion>导入图片时融合两种材质解析</label><button data-raster>从图片生成矢量草稿</button><input type="file" data-image accept="image/png,image/jpeg,image/webp" hidden>');
    const input=field('image'),button=field('raster');
    const rasterMethod=paintMethodField(field('raster-fusion'));
    button.onclick=()=>input.click();
    input.onchange=async()=>{
      const image=input.files[0];if(!image)return;
      button.disabled=true;notify('正在识别图片并重建可编辑路径');
      try {
        const title=image.name.replace(/\.[^.]+$/,'')||'新角色';
        const next=await service({op:'structure.fromRaster',title,data:await readBase64File(image),fusion:rasterMethod.value()});
        saveAs(title+'.svgrig.json',JSON.stringify(next),'application/json');
        notify('已下载分色分析草稿，可继续编辑。交付前请按部件重绘并复核运动。');
      }catch(e){notify(e.message);}
      finally{button.disabled=false;input.value='';}
    };
  }
  function selectPaint(id){
    select(id);
    const exact=list().find(p=>p.id===id),owners=list().filter(p=>p.targets.includes(id));
    const match=exact??(owners.length===1?owners[0]:null);
    if(match){parts.value=match.id;detail();}
    else if(owners.length>1)notify('此绘片关联多个部件，可在部件列表中核对');
  }
  parts.onchange=()=>{detail();if(item())select(item().targets[0]);};
  action('confirm',()=>dispatch({op:'structure.confirm',id:parts.value,value:{kind:kind.value,owner:field('owner').value||null,...(field('axis').value?{axis:item().anchorCandidates[Number(field('axis').value)]}:{})},note:field('note').value}));
  action('reject',()=>dispatch({op:'structure.reject',id:parts.value,note:field('note').value}));
  for(const [actionName,status] of [['acceptlink','confirmed'],['rejectlink','rejected']])action(actionName,()=>dispatch({op:'structure.connection',index:entries().indexOf(selectedLink()),status,note:field('note').value}));
  const controlLabel=document.createElement('label'),control=document.createElement('select');
  controlLabel.append('绑定方式',control);control.append(new Option('刚性骨','rigid'),new Option('沿静止中线弯曲','curve'));
  field('driver').closest('label').before(controlLabel);
  comparison=addStructureComparison(panel,{model,part:item,parameter:()=>field('driver').value.trim()||'motion',control:()=>control.value,note:()=>field('note').value,dispatch,notify});
  control.onchange=field('driver').onchange=comparison;
  const proposal=()=>({op:'structure.bind',id:parts.value,parameter:field('driver').value,control:control.value});
  action('preview',()=>preview(proposal()));action('bind',()=>dispatch(proposal()));action('return',restore);
  panel.ontoggle=()=>{if(panel.open){const current=list().find(p=>p.targets.includes(selected()));if(current)parts.value=current.id;detail();}};
  const refreshReviewJoints=addReviewForm({panel,model,kinds:kind,selection:getSelection,dispatch,notify,onSave:id=>{refresh();parts.value=id;detail();}});
  animeReview=mountAnimeReview(panel,{model,part:item,service,dispatch,preview,notify});
  addInkPanel(panel,{model,selected,service,preview,dispatch,notify});
  const openRegionSkin=addRegionSkinPanel(panel,{model,selected,dispatch,preview,notify});
  native=addNativeOrderPanel(panel,{model,select,dispatch,service,notify});
  continuation=mountContinuationPanel(panel,{model,connection:selectedLink,parameter:()=>field('driver').value.trim()||'hairMotion',note:()=>field('note').value,dispatch,preview,notify,service});
  picker=mountEndpointPicker(panel,{model,dispatch,notify,onChoose:id=>{refresh();field('link').value=id;continuation();}});
  field('link').onchange=continuation;
  const limbHost=document.createElement('div');host.append(limbHost);
  const updateLimb=mountLimbPanel({host:limbHost,model,selected,dispatch,preview,restore,notify,service});
  refresh();return ()=>{refresh();updateLimb();refreshSource?.();refreshTargets?.();refreshPaint?.();};
}
