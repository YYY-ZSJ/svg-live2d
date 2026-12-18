// 逻辑站位只索引绑定与原有截面。实际骨长由目标角色的纵向标尺决定。
export const landmarks=[318,447,632,798,864]
export function validateHeights(heights){
  if(heights===undefined)return
  if(!Array.isArray(heights)||heights.length!==landmarks.length||
    heights[0]!==landmarks[0]||heights.at(-1)!==landmarks.at(-1))
    throw Error('纵向标尺需要颈顶、肩、腰、髋、髋下五个高度，首末值为 318 和 864')
  for(let i=1;i<heights.length;i++){
    if(!Number.isFinite(heights[i])||heights[i]<=heights[i-1])
      throw Error('纵向标尺需要从颈顶向下递增')
  }
  return heights
}
export function heightAt(y,heights){
  if(!heights||y<=landmarks[0]||y>=landmarks.at(-1))return y
  const i=landmarks.findIndex(v=>v>=y)
  const t=(y-landmarks[i-1])/(landmarks[i]-landmarks[i-1])
  return heights[i-1]+t*(heights[i]-heights[i-1])
}
