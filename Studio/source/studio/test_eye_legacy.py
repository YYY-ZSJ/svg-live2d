"""Check two original static-eye characters against an earlier Studio editor page."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from observe import HERE, browser_for, open_page, pack, sync_playwright

# Compare the same source, size and browser. Keep only digests of XML and PNG in memory.
SAMPLE = """async m=>{
  const {openExportFrame}=await import('studio/export-frame.mjs');
  const frame=await openExportFrame(m,{width:384,height:384,readPixels:true});
  const hashes=[];
  async function sha(text){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest)).join(',');
  }
  try{
    for(const reverse of [false,true])for(let j=0;j<=32;j++){
      const t=j/32,pose={...m.pose,blink:reverse?1-t:t};
      if(reverse)for(const axis of ['yaw','pitch','roll']){
        const p=m.rig.parameters[axis];
        pose[axis]=p.min+(p.max-p.min)*t;
      }
      const xml=frame.xml(null,pose),canvas=await frame.rasterize(xml);
      hashes.push([await sha(xml),await sha(canvas.toDataURL('image/png'))]);
    }
    return hashes;
  }finally{frame.close();}
}"""


def render(browser, editor):
    page=open_page(browser,editor,(940,710),False,offline=True)
    try:
        return {name: page.evaluate(SAMPLE,json.loads((HERE/'examples'/(name+'.svgrig.json')).read_bytes()))
                for name in ('crystal','mouse-head')}
    finally:
        page.close()


def run(before):
    with TemporaryDirectory() as folder, sync_playwright() as api, browser_for(api) as browser:
        editor=Path(folder)/'editor.html'
        pack(HERE/'examples/crystal.svgrig.json',editor,'editor')
        old,current=render(browser,before),render(browser,editor)
        for name,rows in current.items():
            for i,(a,b) in enumerate(zip(old[name],rows,strict=True)):
                assert a==b,(name,i,{'xml': a[0]!=b[0], 'png': a[1]!=b[1]})
            print(name,len(rows),'matching SVG and PNG frames')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('before',type=Path,help='Trusted local editor HTML packed with the previous version')
    run(parser.parse_args().before)
