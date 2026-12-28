import {spawnSync} from 'node:child_process'
import {mkdirSync,readFileSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../assets/基准/制作/',import.meta.url))
const read=(folder,name)=>JSON.parse(readFileSync(join(folder,name),'utf8'))
function run(cmd,args){
  const result=spawnSync(cmd,args,{stdio:'inherit',windowsHide:true})
  if(result.status!==0)throw result.error??Error('复建失败 '+args.at(-3))
}
export function checkRig(folder,bodyOnly){
  const r=read(folder,'独立复开.json')
  assert.equal(r.总帧数,312)
  assert.equal(r.姿势数,13)
  assert.equal(r.校正采样数,91)
  assert.equal(r.独立网格,bodyOnly?1:169)
  assert.equal(r.控制骨,bodyOnly?6:73)
  assert.equal(r.顶点数,bodyOnly?2114:86771)
  assert.equal(r.对照顶点次数,r.顶点数*r.校正采样数)
  const gaps=['最大点误差毫米','首尾误差毫米']
  if(!bodyOnly){
    gaps.push('腕口误差毫米','踝口误差毫米','侧摆接缝误差毫米')
    const c=read(folder,'衣料接触.json')
    assert.equal(c.帧数,r.总帧数)
    assert.equal(c.每帧配对数,4141)
    assert.deepEqual(c.相交记录,[])
  }
  for(const k of gaps)assert.ok(r[k]>=0&&r[k]<.01,k)
  return r
}
export function createRig(out,blender,bodyOnly){
  const folder=join(out,'骨架')
  mkdirSync(folder)
  run(process.execPath,[join(root,'衣装取样/骨架数据.mjs'),folder])
  const jobs=['衣装取样/衣装工程.py','检查/独立衣装.py']
  if(!bodyOnly)jobs.push('检查/衣料接触.py')
  for(const file of jobs){
    run(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1',
      '-P',join(root,file),'--',folder])
  }
  checkRig(folder,bodyOnly)
  // 仅移除本次在新目录中生成的坐标缓存，失败时保留现场。
  for(const name of ['衣装坐标.f32','衣装骨架.json'])unlinkSync(join(folder,name))
}
