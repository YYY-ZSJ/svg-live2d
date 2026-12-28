export function uvPreview(pages,parts){
  const meshes=new Map(parts.map(p=>[p.region.name,p.mesh?.attachment]));
  const html=['<!doctype html><meta charset="utf-8"><title>贴图与 UV</title>',
    '<style>body{margin:2rem;background:#22343c;color:white;font:16px system-ui}div{position:relative;width:fit-content;max-width:100%}img{display:block;max-width:100%}svg{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:#fc5;stroke-width:.8}input:not(:checked)~div svg{display:none}</style>',
    '<input type="checkbox" id="uv" checked><label for="uv">显示三角形和区域框</label>'];
  for(const page of pages){
    html.push('<p>'+page.name+'　'+page.width+' × '+page.height+'　'+page.regions.length+' 个部件</p>',
      '<div><img src="'+page.name+'"><svg viewBox="0 0 '+page.width+' '+page.height+'">');
    for(const {name,x,y,width,height} of page.regions){
      const label=name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      html.push('<rect stroke="#48e7ec" x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'"><title>'+label+'</title></rect>');
      const mesh=meshes.get(name);if(!mesh)continue;
      const point=i=>[x+width*mesh.uvs[i*2],y+height*mesh.uvs[i*2+1]].join(',');
      const faces=mesh.triangles;
      for(let j=0;j<faces.length;j+=3)html.push('<path d="M'+faces.slice(j,j+3).map(point).join('L')+'Z"/>');
    }
    html.push('</svg></div>');
  }
  return new Blob(html,{type:'text/html;charset=utf-8'});
}
