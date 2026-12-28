import {mul,rotate} from './geometry.mjs';

const translate=(x,y)=>[1,0,0,1,x,y];
function matrix(x,y,angle,scale,mirror=false){
  return mul(translate(x,y),mul(rotate([0,0],angle),[mirror?-scale:scale,0,0,scale,0,0]));
}
export function cameraMatrix(film,camera,depth=1){
  const x=film.width/2,y=film.height/2;
  return mul(matrix(x,y,-depth*camera.angle,1+(camera.scale-1)*depth),
    translate(-x-depth*(camera.x-x),-y-depth*(camera.y-y)));
}

export function itemMatrix({x,y,angle,scale},width,height,mirror=false){
  return mul(matrix(x,y,angle,scale,mirror),translate(-width/2,-height/2));
}
