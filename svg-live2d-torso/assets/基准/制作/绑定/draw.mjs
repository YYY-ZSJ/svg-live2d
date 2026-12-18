export const group=(id,label,...children)=>['g',{id,...(label?{'inkscape:label':label,'inkscape:groupmode':'layer'}:{})},...children]
export const line=(id,d,fill,stroke,width)=>['path',{id,d,fill,...(stroke?{stroke,'stroke-width':String(width)}:{})}]
export function local(node,transform){
  node[1].transform=transform
  return node
}
export const compact=n=>+n.toFixed(4)
