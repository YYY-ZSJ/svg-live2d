import {heightAt} from '../assets/基准/制作/衣装/height.mjs'
import assert from 'node:assert/strict'
import {assembly} from '../assets/基准/制作/衣装/scene.mjs'
import {fittings} from '../assets/基准/制作/衣装/poses.mjs'
import {skeleton} from '../assets/基准/制作/衣装取样/驱动骨.mjs'
import {weights} from '../assets/基准/制作/衣装取样/蒙皮.mjs'
import {parseDraft,poseDraft,mixPosture} from '../assets/基准/制作/动作/score.mjs'
import {stationTable} from '../assets/基准/制作/衣装/measure.mjs'

const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-6,label+'，实测 '+a+'，预期 '+b)
const ring=64

// 每条无向边必须恰有两个反向的使用者，颈端和髋下的封口也参与。
function closed(mesh){
  const {vertices,faces}=mesh,edges=new Map()
  assert.equal(vertices.length,2114)
  assert.equal(faces.length,2176)
  for(const face of faces){
    for(const [j,a] of face.entries()){
      const b=face[(j+1)%face.length]
      assert.ok(vertices[a]&&vertices[b]&&a!==b)
      const key=Math.min(a,b)*vertices.length+Math.max(a,b)
      const entry=edges.get(key)??{count:0,winding:0}
      entry.count++
      entry.winding+=a<b?1:-1
      edges.set(key,entry)
    }
  }
  for(const e of edges.values())assert.ok(e.count===2&&e.winding===0,'躯干有开边或反面')
  assert.equal(vertices.length-edges.size+faces.length,2)
}
function sections(model,size){
  const trunk=model.parts[0],rows=size?.rows??stationTable
  closed(trunk)
  assert.equal(rows.length,33)
  for(const [i,[y,w,d,z]] of rows.entries()){
    const row=trunk.vertices.slice(i*ring,(i+1)*ring)
    assert.ok(row.every(p=>Math.abs(p[1]-heightAt(y,size?.heights))<1e-6),'截面高度 '+y)
    const xs=row.map(p=>p[0]),zs=row.map(p=>p[2])
    near((Math.max(...xs)-Math.min(...xs))/2,w,'半宽 '+y)
    near((Math.max(...zs)-Math.min(...zs))/2,d,'半深 '+y)
    near((Math.max(...zs)+Math.min(...zs))/2,z,'中心前移 '+y)
    assert.ok(row[0][2]>z&&row[ring/4][0]>0&&row[ring/2][2]<z,'截面相位 '+y)
  }
}

function bonesAtRest(model,only){
  const rig=skeleton(model,only)
  assert.equal(rig.length,only?6:73)
  for(const [i,[name,parent,a,b]] of rig.entries()){
    assert.ok((i===0?parent===-1:parent>=0&&parent<i)&&gap(a,b)>1e-6,name)
  }
  const table=weights(model,rig,only)
  for(const [index,rows] of table.entries()){
    assert.equal(rows.length,model.parts[index].vertices.length)
    for(const row of rows){
      let total=0
      for(let j=0;j<row.length;j+=2){
        assert.ok(rig[row[j]]&&row[j+1]>=0)
        total+=row[j+1]
      }
      // 手指源权重有小数截断，沿用 Blender bind 的归一化前约束。躯干权重须直接归一。
      if(model.parts[index].group.startsWith('arm')&&model.parts[index].name.endsWith('手掌与五指')){
        assert.ok(Math.abs(total-1)<.001,'手指权重无法归一')
      }else near(total,1,'蒙皮权重')
    }
  }
  return rig.length
}

export function structure({size,view}){
  const mode=size?'form':'fit',at=pose=>assembly(pose,mode,size)
  const initial=at({})
  sections(initial,size)
  const bones=bonesAtRest(initial,!!size)
  const poses=[view.pose]
  for(const [i,f] of fittings.entries()){
    poses.push(f.pose,mixPosture(f.pose,fittings[(i+1)%fittings.length].pose,.5))
  }
  let error=0,lengthError=0
  for(const pose of poses){
    const model=at(pose),{rig,parts}=model
    assert.deepEqual(parseDraft(JSON.parse(poseDraft(pose,'outfit')))[0].pose,pose)
    assert.deepEqual(parts[0].faces,initial.parts[0].faces)
    assert.ok(parts.every(m=>m.vertices.every(v=>v.every(Number.isFinite))),'非有限坐标')
    const control=new Map(skeleton(model,!!size).map(([name,,a,b])=>[name,[a,b]]))
    for(const [i,side] of ['L','R'].entries()){
      const socket=rig.shoulderAt(side),hip=rig.hipAt(side)
      const joint=control.get('锁骨.'+(side==='L'?'R':'L'))[1]
      error=Math.max(error,gap(joint,socket))
      if(!size)error=Math.max(error,gap(model.bones[i+3][0],socket),gap(model.bones[i+1][0],hip))
    }
    let distance=0
    for(let y=350;y<798;y++)distance+=gap(rig.point(0,y,0),rig.point(0,y+1,0))
    lengthError=Math.max(lengthError,Math.abs(distance-(heightAt(798,size?.heights)-heightAt(350,size?.heights))))
  }
  near(error,0,'接点漂移')
  near(lengthError,0,'未呼吸时中轴伸缩')
  return {截面数:stationTable.length,每圈点数:ring,躯干顶点:initial.parts[0].vertices.length,控制骨:bones,
    姿势数:fittings.length,中间帧:fittings.length,指定帧:1,接点范围:size?'独立躯干，核对锁骨和肩窝':'全身，核对锁骨、肩臂和髋腿',接点最大偏差:error,弧长最大偏差:lengthError}
}
