import {mkdtempSync,openSync,closeSync,writeSync,writeFileSync,unlinkSync,rmdirSync,existsSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gestures} from '../assets/hand/controls.mjs'
import {handMesh} from '../assets/hand/surface.mjs'
import {subdivision} from '../assets/hand/subdivide.mjs'
import {template} from './atlas.mjs'

// 预设、拇指外展全行程以及每对预设之间的 23 个中间状态。
function* samples(poses){
  for(const [name,p] of gestures){
    yield [name,p]
    for(let i=0;i<=20;i++)yield [name+' · 拇指外展 '+i/20,{...p,thumbFan:i/20}]
  }
  for(const [i,[name,a]] of gestures.entries())for(const [other,b] of gestures.slice(i+1)){
    for(let f=1;f<24;f++){
      const t=f/24
      const pose=Object.fromEntries(Object.keys(a).map(k=>[k,a[k]*(1-t)+b[k]*t]))
      yield [name+' → '+other+' · '+f+'/24',pose]
    }
  }
  if(poses)yield* [['当前角色右手',poses.L],['当前角色左手',poses.R]]
}

function writeSamples(meta,bin,poses,model){
  const surface=subdivision(template)
  const names=[],fd=openSync(bin,'wx')
  try{
    for(const [name,local] of samples(poses)){
      const mesh=handMesh(model,{turn:0,tilt:0,wrist:0,...local})
      const values=new Float32Array(surface.positions(mesh.vertices).flat())
      if(writeSync(fd,values)!==values.byteLength)throw Error('测试表面写入不完整')
      names.push(name)
    }
  }finally{closeSync(fd)}
  writeFileSync(meta,JSON.stringify({names,vertices:surface.rest.length,faces:surface.faces}),{flag:'wx'})
}

export function collisions(blender,poses,model=template){
  const dir=mkdtempSync(join(tmpdir(),'svg-hand-'))
  const meta=join(dir,'samples.json'),bin=join(dir,'samples.f32')
  const script=fileURLToPath(new URL('overlap.py',import.meta.url))
  try{
    writeSamples(meta,bin,poses,model)
    const r=spawnSync(blender,['--background','--factory-startup','--disable-autoexec',
      '--python-exit-code','1','-P',script,'--',meta,bin],{encoding:'utf8',windowsHide:true})
    if(r.error)throw r.error
    if(r.status!==0)throw Error((r.stdout+'\n'+r.stderr).slice(-1400))
    const line=r.stdout.split(/\r?\n/).find(s=>s.startsWith('BVH OK '))
    if(!line)throw Error('未获得 Blender 自交检查结果')
    console.log(line)
  }finally{
    for(const file of [meta,bin])if(existsSync(file))unlinkSync(file)
    rmdirSync(dir)
  }
}
