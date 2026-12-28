import {layoutPages,place,border} from './atlas-layout.mjs';
import {uvPreview} from './atlas-preview.mjs';
import {encodeAtlas} from './atlas-pixels.mjs';

export async function writeAtlas(parts,zip,{atlasSize,pma=false}){
  const pages=layoutPages(parts.map(p=>p.region),atlasSize),tiles=new Map(parts.map(p=>[p.region.name,p.tile]));
  for(const page of pages){
    const canvas=document.createElement('canvas');canvas.width=page.width;canvas.height=page.height;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    for(const region of page.regions)place(ctx,tiles.get(region.name),region);
    await zip.add(page.name,await encodeAtlas(canvas,page.regions,pma));
  }
  await zip.add('uv-preview.html',uvPreview(pages,parts));
  return {pages,pma,border,bytesRGBA:pages.reduce((n,p)=>n+p.width*p.height*4,0)};
}
