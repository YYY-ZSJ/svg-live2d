// 这里只比较创作内容。重放可能使用不同的历史、选择和版本号。
export function sameDrawing(left,right){
  return ['title','view','source','rig','animation','pose','resources'].every(key=>
    JSON.stringify(left[key])===JSON.stringify(right[key]));
}
