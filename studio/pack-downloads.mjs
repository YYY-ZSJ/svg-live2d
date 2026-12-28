import {readFileSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';

// file: links to another document can navigate instead of downloading it.
// Keep exact text bytes, including BOM, history and original line endings.
export function downloadScript(root,paths){
  const files={};
  for(const name of paths){
    const data=readFileSync(path.join(root,name));
    files[name]=gzipSync(data).toString('base64');
  }
  const json=JSON.stringify(files).replaceAll('<','\\u003c');
  return '<script type="module">if(location.protocol==="file:")('+attachDownloads.toString()+')('+json+');</script>';
}

function attachDownloads(files){
  document.addEventListener('click',async event=>{
    const link=event.target.closest('a[download]');
    const path=link?.getAttribute('href');
    if(event.defaultPrevented||!Object.hasOwn(files,path))return;
    event.preventDefault();
    try{
      const compressed=Uint8Array.from(atob(files[path]),c=>c.charCodeAt(0));
      const body=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
      const url=URL.createObjectURL(await new Response(body).blob());
      const save=document.createElement('a');
      save.download=link.download||path.split('/').at(-1);
      save.href=url;
      save.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }catch{
      alert('无法在此浏览器下载。文件已随页面保存在 '+path);
    }
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  process.stdout.write(downloadScript(process.argv[2],JSON.parse(readFileSync(0,'utf8'))));
}
