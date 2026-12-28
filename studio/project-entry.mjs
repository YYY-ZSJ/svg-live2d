import {svgXml} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {readProjectFile} from './import-browser.mjs';

export function mountProjectEntry({canvas,load,model,save}){
  const dialog=document.createElement('dialog');
  dialog.className='project-entry';dialog.setAttribute('aria-labelledby','entry-heading');
  dialog.innerHTML=`<form>
    <h2 id="entry-heading"></h2>
    <div data-settings>
      <label>工程名称<input name="title" required value="新工程"></label>
      <div class="sizes"><label>宽度<input name="width" type="number" required min="1" value="1280"></label>
      <label>高度<input name="height" type="number" required min="1" value="720"></label></div>
      <div class="presets"></div>
    </div>
    <div data-choose>
      <button type="button" class="drop">选择文件或拖放到这里<small>SVG · SVGRIG · JSON</small></button>
      <input name="file" type="file" accept=".svg,.json,.svgrig" hidden>
      <p data-file></p>
    </div>
    <p data-current></p><output role="alert"></output>
    <div class="choices"><button type="button" data-backup>另存当前工程</button>
      <button type="button" data-cancel>取消</button><button type="submit"></button></div>
    </form>`;
  const field=selector=>dialog.querySelector(selector);
  const form=field('form'),fields=form.elements,choose=field('[data-choose]'),settings=field('[data-settings]');
  const submit=field('[type="submit"]'),note=field('output'),drop=field('.drop');
  let file,attempt=0;
  function select(files){
    attempt++;
    file=files.length===1?files[0]:null;
    field('[data-file]').textContent=file?.name??'';
    note.textContent=files.length>1?'请一次打开一个文件':'';
    submit.disabled=!file;
  }
  function show(create,files=[]){
    const current=model(),empty=!current.revision&&current.source.svg.length===2;
    settings.hidden=!create;choose.hidden=create;
    field('[data-current]').textContent=empty?'': '继续将替换当前视图「'+current.title+'」。如有改动，请先另存。';
    field('[data-backup]').hidden=empty;
    field('h2').textContent=create?'新建工程':'打开 SVG 或工程';
    submit.textContent=create?'创建画布':'打开文件';
    for(const input of settings.querySelectorAll('input'))input.disabled=!create;
    select(files);if(create)submit.disabled=false;
    if(!dialog.open)dialog.showModal();
    if(create)fields.namedItem('title').select();else drop.focus();
  }
  for(const [name,width,height] of [['横屏',1920,1080],['竖屏',1080,1920],['方形',1024,1024]]){
    const preset=document.createElement('button');preset.type='button';preset.textContent=name;
    preset.title=width+' × '+height;
    preset.onclick=()=>{
      fields.width.value=width;fields.height.value=height;
      for(const button of field('.presets').children)button.setAttribute('aria-pressed',button===preset);
    };
    field('.presets').append(preset);
  }
  field('.sizes').oninput=()=>{
    for(const button of field('.presets').children)button.removeAttribute('aria-pressed');
  };
  field('[data-backup]').onclick=save;
  field('[data-cancel]').onclick=()=>dialog.close();
  dialog.onclose=()=>{if(dialog.open)return;attempt++;file=null;fields.file.value='';};
  drop.onclick=()=>fields.file.click();
  fields.file.onchange=()=>select(fields.file.files);
  form.onsubmit=async e=>{
    e.preventDefault();
    const id=++attempt,original=model(),revision=original.revision;
    note.textContent='';submit.disabled=true;
    try{
      const data=settings.hidden?await readProjectFile(file):
        blankProject(fields.namedItem('title').value.trim(),fields.width.valueAsNumber,fields.height.valueAsNumber);
      if(!dialog.open||attempt!==id)return;
      if(model()!==original||original.revision!==revision)throw Error('当前工程已变更，请重新选择文件');
      load(data);dialog.close();
    }catch(err){if(id===attempt)note.textContent=err.message;}
    finally{if(id===attempt)submit.disabled=false;}
  };
  for(const area of [canvas,dialog]){
    area.addEventListener('dragover',event=>{
      if(!event.dataTransfer.types.includes('Files'))return;
      event.preventDefault();event.dataTransfer.dropEffect='copy';
    });
    area.addEventListener('drop',event=>{
      if(!event.dataTransfer.types.includes('Files'))return;
      event.preventDefault();show(false,event.dataTransfer.files);
    });
  }
  document.body.append(dialog);
  const button=document.getElementById('newProject');
  button.hidden=false;button.onclick=()=>show(true);
  const refresh=mountStart(canvas,model,button.onclick,()=>document.getElementById('open').click(),load);
  if(location.hash==='#open'||location.hash==='#new')show(location.hash==='#new');
  return refresh;
}

function mountStart(canvas,model,create,open,load){
  const example=document.getElementById('starter');
  if(!example)return;
  const starter=JSON.parse(example.textContent),initial=model();
  if(location.hash==='#portrait'){
    load(starter);
    return;
  }
  const welcome=document.createElement('section');
  welcome.className='start-panel';
  welcome.setAttribute('aria-label','开始创作');
  welcome.innerHTML=`<div class="start-actions">
    <div class="start-art" aria-hidden="true"><svg viewBox="0 0 150 54">
      <path d="M7 44Q46 -18 80 25T143 9" fill="none" stroke="#0c8a7f" stroke-width="2.5"/>
      <path d="M59 4 100 46" stroke="#7e97b0" stroke-width="1.5"/>
      <g fill="#fff" stroke="#008275" stroke-width="2"><circle cx="59" cy="4" r="3"/><circle cx="100" cy="46" r="3"/>
      <path d="M3 40h8v8H3zM139 5h8v8h-8z"/><path fill="#26cbb1" d="M75 20h10v10H75z"/></g></svg></div>
    <h2>开始创作</h2>
    <p>将 SVG 或工程文件拖到这里</p>
    <div class="start-buttons"><button data-choose>打开文件</button><button data-new>新建画布</button></div>
    <button class="start-example"><img alt=""><span><b>巡夜猫</b>试调转头、眨眼和视线</span><span aria-hidden="true">↗</span></button>
    <button class="start-skip">进入空白画布</button>
  </div>`;
  const find=selector=>welcome.querySelector(selector);
  find('img').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgXml(starter.source.svg));
  find('[data-new]').onclick=create;
  find('[data-choose]').onclick=open;
  find('.start-example').onclick=()=>load(starter);
  find('.start-skip').onclick=()=>welcome.remove();
  canvas.append(welcome);
  return ()=>{
    if(model()!==initial||model().revision)welcome.remove();
  };
}
