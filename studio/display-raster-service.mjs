import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const workerPath=fileURLToPath(new URL('./display_raster.py',import.meta.url));

export function displayRasterService() {
  let active;
  function start() {
    const child=spawn(process.env.PYTHON??'python',['-B','-u','-X','utf8',workerPath],{windowsHide:true,stdio:['pipe','pipe','pipe']});
    const queue=[],worker={child,queue};let reason='';
    function stopped(message){
      if(active===worker)active=undefined;
      for(const job of queue.splice(0))job.reject(Error(message));
    }
    child.stderr.on('data',chunk=>{reason=(reason+chunk.toString()).slice(-1000);});
    child.on('error',error=>stopped('无法启动本机合成器 · '+error.message));
    child.stdin.on('error',error=>stopped('无法写入本机合成器 · '+error.message));
    child.on('close',()=>stopped('本机合成器已关闭 · '+reason));
    createInterface({input:child.stdout}).on('line',line=>{
      const job=queue.shift();
      if(!job)return;
      try{
        const answer=JSON.parse(line);
        if(typeof answer.png!=='string')throw Error(answer.error??'本机合成器返回无效画面');
        job.resolve(Buffer.from(answer.png,'base64'));
      }catch(error){job.reject(error);}
    });
    return worker;
  }
  return {
    render(xml){
      const worker=active??=start();
      return new Promise((resolve,reject)=>{
        worker.queue.push({resolve,reject});
        worker.child.stdin.write(JSON.stringify(xml)+'\n');
      });
    },
    close(){active?.child.stdin.end();}
  };
}
