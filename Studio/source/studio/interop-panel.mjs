import {prepareImport,exportFormat} from './interop.mjs';
import {readSpineTextures} from './interop-spine-textures.mjs';
import {bridgePanel} from './cubism-bridge-panel.mjs';
import {readExchangeZip,readModelFolder} from './cubism-files.mjs';
import {exportAssets} from './cubism-assets.mjs';
import {packExchange} from './interop-spine-package.mjs';

export function mountInteropPanel({host,model,dispatch,notify,saveAs}) {
  let pending=null;
  const details=document.createElement('details');host.append(details);
  function add(tag,label) {const el=document.createElement(tag);el.textContent=label;details.append(el);return el;}
  details.dataset.keywords='导入动作 导入表情 导入Spine 参数映射 model3 motion3 exp3 Live2D Cubism';
  add('summary','外部格式交换');
  const type=add('select','');type.setAttribute('aria-label','交换格式');
  for(const [value,label] of [['cubism-cdi3','Cubism 显示信息 cdi3'],['cubism-model3','Cubism 清单目录或迁移 ZIP'],['cubism-bindings','Cubism 参数快照或本机 Editor'],['spine-4.2','Spine 4.2 骨架 JSON'],['cubism-motion3','Cubism 动作 motion3'],['cubism-exp3','Cubism 表情 exp3'],['cubism-pose3','Cubism 部件切换 pose3'],['cubism-physics3','Cubism 物理 physics3（近似）']]){
    const opt=document.createElement('option');opt.value=value;opt.textContent=label;type.append(opt);
  }
  const input=add('input','');input.type='file';input.accept='.json';input.setAttribute('aria-label','外部 JSON 文件');
  const collection=add('label','选择 model3.json 所在目录，仅读取关联 JSON。也可以在上方选择 Studio 迁移 ZIP。');
  const folder=document.createElement('input');folder.type='file';folder.webkitdirectory=true;folder.multiple=true;
  folder.setAttribute('aria-label','Cubism 清单目录');collection.append(folder);collection.hidden=true;
  const textures=add('label','可选贴图 · 分件 PNG 或 .atlas 和全部 PNG 分页'),images=document.createElement('input');
  images.type='file';images.multiple=true;images.accept='.png,.atlas,.txt';images.setAttribute('aria-label','Spine 本机贴图');
  textures.hidden=true;textures.append(images);
  const legacy=add('label','按 4.2.22 保持首个剪切权重（忽略后续剪切权重键）');
  const first=document.createElement('input');first.type='checkbox';legacy.prepend(first);legacy.hidden=true;
  const label=add('label','映射选项（JSON）'),config=document.createElement('textarea');
  config.value='{}';config.setAttribute('aria-label','外部格式映射选项');config.style.width='100%';label.append(config);
  const report=document.createElement('pre');report.style.whiteSpace='pre-wrap';report.style.overflowWrap='anywhere';
  const opts=()=>JSON.parse(config.value||'{}');
  async function prepare(){
    const format=type.value,options=opts();
    if(format==='cubism-bindings'&&bridge.data)return prepareImport(model(),format,bridge.data,options);
    if(format==='cubism-model3'){
      const zip=input.files[0];
      const data=zip?await readExchangeZip(zip):await readModelFolder(folder.files,options.modelFile);
      return prepareImport(model(),format,data,options);
    }
    if(!input.files[0])throw Error('请选择外部 JSON 文件');
    const data=JSON.parse((await input.files[0].text()).replace(/^\uFEFF/,''));
    if(format==='spine-4.2'&&first.checked)options.transformShear='first';
    if(format==='spine-4.2'&&images.files.length)options.textures=await readSpineTextures(images.files);
    return prepareImport(model(),format,data,options);
  }
  function button(title,run) {
    const b=add('button',title);b.type='button';
    b.onclick=async()=>{try{const result=await run();report.textContent=JSON.stringify(result.report,null,2);}catch(e){notify(e.message);}};
    return b;
  }
  const invalidate=()=>{pending=null;report.textContent='';};
  const bridge=bridgePanel({host:details,notify,saveAs,onClear:invalidate,onResult(data){
    input.value='';pending=prepareImport(model(),type.value,data,opts());
    report.textContent=JSON.stringify(pending.report,null,2);
  }});
  bridge.reset(false);
  const hint=add('p','需要带贴图的 Spine 动画包时，请打开「导出画面与动画」，选择逐帧保真或可编辑骨架。');
  hint.hidden=true;
  type.onchange=()=>{
    bridge.reset(type.value==='cubism-bindings');input.value='';folder.value='';first.checked=false;
    const batch=type.value==='cubism-model3';
    collection.hidden=zipExport.hidden=!batch;jsonExport.hidden=batch;
    input.accept=batch?'.zip':'.json';
    input.setAttribute('aria-label',batch?'Cubism 迁移 ZIP':'外部 JSON 文件');
    hint.hidden=legacy.hidden=textures.hidden=repack.hidden=type.value!=='spine-4.2';
  };
  input.onchange=()=>{folder.value='';bridge.reset(type.value==='cubism-bindings');};
  folder.onchange=()=>{input.value='';invalidate();};
  first.onchange=images.onchange=invalidate;config.oninput=invalidate;
  button('检查可转换内容',async()=>{pending=null;pending=await prepare();return pending;});
  button('导入到工程',async()=>{
    const r=pending??await prepare();
    if(r.command)await dispatch(r.command);else notify('没有可写入的内容，请查看检查报告');
    pending=null;return r;
  });
  const zipExport=button('导出动作、表情与参数包',async()=>{
    const project=model(),r=await exportAssets(project,opts());
    saveAs(project.title+'.cubism-assets.zip',r.file,'application/zip');
    return r;
  });
  zipExport.hidden=true;
  const jsonExport=button('导出外部 JSON',()=>{
    const r=exportFormat(model(),type.value,opts());
    const suffix=type.value==='spine-4.2'?'spine':type.value.slice('cubism-'.length);
    saveAs(model().title+'.'+suffix+'.json',JSON.stringify(r.data,null,2),'application/json');
    return r;
  });
  const repack=button('导出 Spine 原动作与贴图 ZIP',async()=>{
    const project=model(),r=await packExchange(project,opts());
    saveAs(project.title+'.spine.zip',r.file,'application/zip');
    return r;
  });
  repack.hidden=true;
  details.append(report);
  return ()=>{};
}
