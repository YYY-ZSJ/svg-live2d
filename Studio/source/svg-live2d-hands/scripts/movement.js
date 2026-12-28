async input => {
  const {decode} = await import('studio/hand-pose.mjs')
  const {fittedSvg,mountFitted} = await import('studio/hand-fit.mjs')
  const {projector} = await import('studio/hand-render.mjs')
  const {default:mesh} = await import('studio/hand-shape.mjs')
  const {gestures} = await import('studio/hand-controls.mjs')
  const state=decode(input)
  // 此时页面已载入固定的非对称试验姿势。单独克隆一棵树，不改变用户的画面。
  const svg=document.querySelector('#placement svg').cloneNode(true)
  const project=projector(mesh),draw=mountFitted(svg,project)
  const parser=new DOMParser()
  const steps=48
  let error=0,updates=0
  for(let i=0;i<=steps;i++){
    const t=i/steps,angle=t*Math.PI*2
    const radius=214+33*Math.sin(angle)
    for(const [j,side] of ['L','R'].entries()){
      const arm=state.layout[j===0?'right':'left']
      const theta=angle+j*Math.PI/2
      arm.wrist=[arm.elbow[0]+radius*Math.cos(theta),arm.elbow[1]+radius*Math.sin(theta)]
      const p=state.poses[side]
      p.turn=(t-.5)*360*(j?-1:1)
      p.tilt=Math.sin(angle)*60
      p.wrist=Math.cos(angle)*45
      const a=gestures[j][1],b=gestures[j+2][1]
      for(const k in a)p[k]=(1-t)*a[k]+t*b[k]
    }
    draw(state)
    const expected=parser.parseFromString(fittedSvg(state,project),'image/svg+xml')
    for(const [side,role] of [['L','right'],['R','left']]){
      const group=svg.querySelector('#hand_model_'+side)
      const m=group.transform.baseVal.consolidate().matrix
      const path=group.querySelector('#model_skin_'+side)
      const length=-Number(path.getAttribute('d').match(/^M(-?[0-9.]+)/)[1])
      for(const [loc,x] of [['elbow',-length],['wrist',0]]){
        const p=new DOMPoint(x,0).matrixTransform(m),[u,v]=state.layout[role][loc]
        error=Math.max(error,Math.hypot(p.x-u,p.y-v))
      }
      for(const node of group.querySelectorAll('path')){
        if(node.getAttribute('d')!==expected.getElementById(node.id).getAttribute('d'))throw Error('静态与动态路径不一致 '+node.id)
        updates++
      }
    }
  }
  if(!(error<.001)||updates!==(steps+1)*8)throw Error('实绘肘腕或图层异常 '+error+' / '+updates)
  return {帧数:steps+1,路径:updates,端点最大误差:error}
}
