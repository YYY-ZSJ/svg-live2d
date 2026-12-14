import {prepareImport,exportFormat} from './interop.mjs';

export function mountInteropPanel({host,model,dispatch,notify,saveAs}) {
  let pending=null;
  const details=document.createElement('details');host.append(details);
  function add(tag,label) {const el=document.createElement(tag);el.textContent=label;details.append(el);return el;}
  add('summary','外部格式交换');
  const type=add('select','');type.setAttribute('aria-label','交换格式');
  for(const [value,label] of [['cubism-cdi3','Cubism 显示信息 cdi3'],['spine-4.2','Spine 4.2 骨架 JSON']]){
    const opt=document.createElement('option');opt.value=value;opt.textContent=label;type.append(opt);
  }
  const input=add('input','');input.type='file';input.accept='.json';input.setAttribute('aria-label','外部 JSON 文件');
  const label=add('label','映射选项（JSON）'),config=document.createElement('textarea');
  config.value='{}';config.setAttribute('aria-label','外部格式映射选项');config.style.width='100%';label.append(config);
  const report=document.createElement('pre');report.style.whiteSpace='pre-wrap';report.style.overflowWrap='anywhere';
  const opts=()=>JSON.parse(config.value||'{}');
  async function prepare(){
    if(!input.files[0])throw Error('请选择外部 JSON 文件');
    return prepareImport(model(),type.value,JSON.parse((await input.files[0].text()).replace(/^\uFEFF/,'')),opts());
  }
  function button(title,run) {
    const b=add('button',title);b.type='button';
    b.onclick=async()=>{try{const result=await run();report.textContent=JSON.stringify(result.report,null,2);}catch(e){notify(e.message);}};
  }
  const invalidate=()=>{pending=null;report.textContent='';};
  const hint=add('p','需要带贴图的 Spine 动画包时，请打开「导出画面与动画」，选择逐帧保真或可编辑骨架。');
  hint.hidden=true;
  type.onchange=()=>{invalidate();hint.hidden=type.value!=='spine-4.2';};
  input.onchange=invalidate;config.oninput=invalidate;
  button('检查可转换内容',async()=>{pending=null;pending=await prepare();return pending;});
  button('导入到工程',async()=>{const r=pending??await prepare();await dispatch(r.command);pending=null;return r;});
  button('导出外部 JSON',()=>{
    const r=exportFormat(model(),type.value,opts());
    saveAs(model().title+(type.value==='cubism-cdi3'?'.cdi3.json':'.spine.json'),JSON.stringify(r.data,null,2),'application/json');
    return r;
  });
  details.append(report);
  return ()=>{};
}
