export const validParamId=id=>typeof id==='string'&&/^[\p{L}_][\p{L}\d_.:-]*$/u.test(id)&&
  !['constructor','prototype','__proto__'].includes(id);

// Automatic input and viseme mappings follow the original channel across ID swaps.
export function channelId(parameters,name){
  if(Object.hasOwn(parameters,name)&&!parameters[name].channel)return name;
  return Object.keys(parameters).find(id=>parameters[id].channel===name);
}
