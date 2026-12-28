// 研究页的哑光模型查看器。皮套使用独立的 SVG 描边，不引用 WebGL。
const vertex=`
attribute vec3 pos;
attribute vec3 norm;
varying vec3 n;
uniform vec2 frame;
uniform vec2 offset;
uniform mat3 rotation;
uniform float mirror;
void main(){
  vec3 p=rotation*pos;
  n=(rotation*norm)*vec3(mirror,1.,1.);
  gl_Position=vec4((p.xy-offset)*vec2(mirror,-1.)/frame,-p.z/384.,1.);
}`
export const lamp={direction:[.32,-.75,.66],ambient:.42,diffuse:.55,rim:.115}
const fragment=`
precision mediump float;
varying vec3 n;
void main(){
  vec3 dir=normalize(n);
  float key=dot(dir,normalize(vec3(${lamp.direction.join(',')})));
  float rim=1.-abs(dir.z);
  float shade=clamp(${lamp.ambient}+key*${lamp.diffuse},0.,1.);
  vec3 base=mix(vec3(.40,.44,.55),vec3(.995,.938,.84),shade);
  gl_FragColor=vec4(base+${lamp.rim}*rim*rim,1.);
}`
// 三角形、面法线与顶点归一化只定义一次。矢量研究图也使用这组数值。
export function surfaceBuffers({vertices,faces}){
  const xyz=new Float32Array(vertices.length*3),dir=new Float32Array(xyz.length),tri=[]
  vertices.forEach(([x,y,z],i)=>{xyz[3*i]=x;xyz[3*i+1]=y;xyz[3*i+2]=z})
  for(const f of faces){
    for(let i=2;i<f.length;i++){
      const a=3*f[0],b=3*f[i-1],c=3*f[i]
      tri.push(a/3,b/3,c/3)
      const x=xyz[b]-xyz[a],y=xyz[b+1]-xyz[a+1],z=xyz[b+2]-xyz[a+2]
      const h=xyz[c]-xyz[a],j=xyz[c+1]-xyz[a+1],k=xyz[c+2]-xyz[a+2]
      for(const l of [a,b,c]){
        dir[l]+=y*k-z*j;dir[l+1]+=z*h-x*k;dir[l+2]+=x*j-y*h
      }
    }
  }
  for(let i=0;i<dir.length;i+=3){
    const len=Math.hypot(dir[i],dir[i+1],dir[i+2])||1
    dir[i]/=len;dir[i+1]/=len;dir[i+2]/=len
  }
  return {xyz,dir,tri}
}

export function clay(canvas){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true,premultipliedAlpha:false})
  if(!gl)return
  const pipe=gl.createProgram()
  function shader(type,src){
    const code=gl.createShader(type)
    gl.shaderSource(code,src);gl.compileShader(code)
    if(!gl.getShaderParameter(code,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(code))
    gl.attachShader(pipe,code)
  }
  shader(gl.VERTEX_SHADER,vertex);shader(gl.FRAGMENT_SHADER,fragment)
  gl.linkProgram(pipe);gl.useProgram(pipe);gl.enable(gl.DEPTH_TEST)
  const location=k=>gl.getUniformLocation(pipe,k)
  function attr(key){
    const buf=gl.createBuffer(),at=gl.getAttribLocation(pipe,key)
    gl.enableVertexAttribArray(at)
    return data=>{
      gl.bindBuffer(gl.ARRAY_BUFFER,buf)
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW)
      gl.vertexAttribPointer(at,3,gl.FLOAT,false,0,0)
    }
  }
  const verts=attr('pos'),norms=attr('norm')
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
  return ({vertices,faces},{turn=0,tilt=0,wrist=0,side=1,size=280,origin=[55,0]}={})=>{
    const {xyz,dir,tri}=surfaceBuffers({vertices,faces})
    const rad=Math.PI/180,c=Math.cos(turn*rad),s=Math.sin(turn*rad),p=Math.cos(tilt*rad),q=Math.sin(tilt*rad)
    const u=Math.cos(wrist*rad),v=Math.sin(wrist*rad)
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform2f(location('frame'),size/2,size*canvas.height/(2*canvas.width))
    gl.uniform2fv(location('offset'),origin);gl.uniform1f(location('mirror'),side)
    gl.uniformMatrix3fv(location('rotation'),false,new Float32Array([
      p*u,-p*v,q, v*c-q*u*s,u*c+q*v*s,p*s, -v*s-q*u*c,-u*s+q*v*c,p*c]))
    verts(xyz);norms(dir)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(tri),gl.DYNAMIC_DRAW)
    gl.drawElements(gl.TRIANGLES,tri.length,gl.UNSIGNED_SHORT,0)
  }
}
