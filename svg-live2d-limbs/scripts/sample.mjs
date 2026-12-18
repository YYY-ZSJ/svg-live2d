import {createHash} from 'node:crypto'
import {scene,viewScene,pen} from '../assets/基准/制作/肢体/scene.mjs'
import {actions,elbowDemo} from '../assets/基准/制作/动作/poses.mjs'
import {score} from '../assets/基准/制作/动作/score.mjs'
import {neutral} from '../assets/基准/制作/动作/joints.mjs'
const draw=pen(1.66)
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
export function stamp(){
  const rows=[]
  for(const [clip,t,kind,side,yaw,pitch] of [
    ['rest',0,'arm','R',0,0],['flex',.46,'arm','L',25,8],['wave',.95,'arm','R',-90,-5],
    ['squat',0,'leg','L',42,0],['march',.4,'leg','R',90,8],['kick',.35,'leg','L',180,0]
  ]){
    const job=[...actions,elbowDemo].find(x=>x.id===clip)
    const model=scene(job?score(job).at(t):neutral,side,kind)
    const meshes=[...model.skin,...model.shoe].map(m=>[m.vertices.map(p=>p.map(c=>Math.round(c*1e5))),m.faces])
    rows.push([clip,side,hash(meshes),hash(draw(viewScene(model,yaw,pitch)))])
  }
  return rows
}
