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
    preset.onclick=()=>{fields.width.value=width;fields.height.value=height;};
    field('.presets').append(preset);
  }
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
  if(location.hash==='#open'||location.hash==='#new')show(location.hash==='#new');
}
