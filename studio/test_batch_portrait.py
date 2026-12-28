"""在本机用有权限的 Studio 头部工程核对多层 SVG 和动态眼部图集。"""
import argparse
import hashlib
import json
import subprocess
import tempfile
import time
from pathlib import Path
from test_batch_browser import INIT, compare, sync_playwright, FLAGS
from observe import HERE

POSES = [(0,0,0,0,0), (1,-.5,.3,.7,.5), (-1,1,.6,-1,1), (.3,-1,1,0,0), (.7,1,.2,.5,.6)]


def run(path, out, capture=False):
    flags=[f for f in FLAGS if f!='--disable-gpu']
    out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, api.chromium.launch(channel='chrome',args=flags) as browser:
        folder=Path(tmp)/"sdk"
        subprocess.run(["node",HERE/"cli.mjs","sdk",path,folder],check=True,stdout=subprocess.DEVNULL)
        _,_,width,height=json.loads(path.read_bytes())['view']
        scale=min(1,1080/max(width,height))
        viewport=dict(width=max(1,round(width*scale)),height=max(1,round(height*scale)))
        page=browser.new_page(viewport=viewport,device_scale_factor=1)
        page.on("pageerror",lambda e:print(str(e)[:220]))
        page.goto((folder/'index.html').as_uri())
        page.wait_for_function('!!window.svgLive2D')
        start=time.perf_counter()
        page.evaluate(INIT.replace('window.frame=', 'window.pairs=both;window.frame='),1)
        report=dict(sha256=hashlib.sha256(path.read_bytes()).hexdigest(),firstMs=1000*(time.perf_counter()-start),
                    chrome=browser.version,viewport=viewport,poses=[])
        for i, pose in enumerate(POSES):
            result=page.evaluate("""([yaw,pitch,blink,gaze,open])=>{
              for(const a of pairs[0]){
                const defs=svgLive2D.model.rig.parameters,values={};
                for(const [id,v] of Object.entries({yaw,pitch,blink,blinkL:blink,blinkR:blink,gazeX:gaze,gazeY:-gaze,open,mouth:open,jawOpen:open})){
                  if(!defs[id])continue;
                  const {min,max}=defs[id];values[id]=v*(v<0?-min:max);
                }
                a.input("test",values);
              }
              return frame(.13);
            }""",pose)
            assert not result['errors'],result['errors']
            errors=compare(page,'portrait-'+str(i),out.parent if capture else None)
            report['poses'].append(dict(pose=pose,stats=result['stats'],**errors))
            print(i,round(errors['mae'],4),round(errors['strong'],5),result['stats']['drawCalls'],flush=True)
        assert not page.evaluate('done()')
        out.write_text(json.dumps(report,indent=2),encoding='utf8',newline='\n')
        assert all(p['mae']<2 and p['strong']<.025 for p in report['poses'])


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--capture',action='store_true')
    args=parser.parse_args()
    run(args.project,args.output,args.capture)
