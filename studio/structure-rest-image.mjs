import {svgXml} from './model.mjs';
import {materializeResources} from './release-resources.mjs';

export function restImage(model){
  const doc=new DOMParser().parseFromString(svgXml(model.source.svg),'image/svg+xml'),root=doc.documentElement;
  materializeResources(root,model.resources);
  root.setAttribute('viewBox',model.view.join(' '));root.setAttribute('width',model.view[2]);root.setAttribute('height',model.view[3]);
  root.setAttribute('preserveAspectRatio','none');
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root));
}
