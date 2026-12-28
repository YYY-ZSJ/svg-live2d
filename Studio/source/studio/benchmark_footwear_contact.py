"""Compare the frozen contact sampler and the current Studio on identical editable projects."""
import argparse
import base64
import json
import platform
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,pack
from test_export_media import truth_page
from verify_footwear_contact import PROTOCOL,read,write

BASELINE='40c18cf'
SAMPLES="""()=>{const a=[];for(let i=0;i<24;i++){const t=(i+.25)/12,start=performance.now();
    renderTruth(t);document.body.getBoundingClientRect();a.push(performance.now()-start);}return a;}"""

def archived_modules(html,baseline=BASELINE):
    imports=json.loads(re.search('<script type="importmap">(.*?)</script>',html).group(1))['imports']
    for module in ('modeling-runtime.mjs','skin-surface.mjs','mesh-bezier.mjs','mesh-path-surface.mjs'):
        raw=subprocess.check_output(['git','-C',str(HERE),'show',baseline+':studio/'+module]).decode('utf8')
        browser=re.sub(r"""(\b(?:from|import)\s*)(['"])\./([\w./-]+\.mjs)\2""",lambda v:v[1]+v[2]+'studio/'+v[3]+v[2],raw)
        html=html.replace(imports['studio/'+module],'data:text/javascript;base64,'+base64.b64encode(browser.encode()).decode())
    return html

def run(dest,baseline=BASELINE):
    report={'baseline':baseline,'os':platform.platform(),'metric':'synchronous runtime evaluation and forced layout; no screenshot, video encoder, GPU paint or transfer',
            'warmup':6,'deviceScaleFactor':1,'cases':{}}
    if platform.system()=='Windows':
        report['processor']=subprocess.check_output(['powershell','-NoProfile','-Command','(Get-CimInstance Win32_Processor | Select-Object -First 1).Name'],encoding='utf8').strip()
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        folder=Path(tmp);report['chrome']=browser.version
        for case in read(PROTOCOL)['cases']:
            name=case['name'];p=folder/(name+'.json')
            with zipfile.ZipFile(PROTOCOL.parent/'replays'/name/'editable.zip') as z:p.write_bytes(z.read('contact.svgrig.json'))
            size=tuple(read(PROTOCOL.parent/case['registered']/'points.json')['imageSize']);entry=folder/(name+'.html');pack(p,entry)
            before=folder/(name+'-baseline.html');before.write_text(archived_modules(entry.read_text('utf8'),baseline),encoding='utf8')
            pages={k:truth_page(browser,f,size) for k,f in [('baseline',before),('current',entry)]};times={key:[] for key in pages}
            for pg in pages.values():pg.evaluate('()=>{for(let i=0;i<6;i++){renderTruth((i+.5)/6);document.body.getBoundingClientRect();}}')
            for key in ('baseline','current','current','baseline'):times[key]+=pages[key].evaluate(SAMPLES)
            rig=read(p)['rig'];report['cases'][name]={'size':size,'skins':len(rig['skins']),'links':len(rig.get('meshLinks',[])),
                'ms':{k:{'median':round(float(np.median(v)),3),'p95':round(float(np.quantile(v,.95)),3),'samples':v} for k,v in times.items()}}
            for pg in pages.values():pg.close()
    write(dest,report)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);p.add_argument('--baseline',default=BASELINE)
    args=p.parse_args();run(args.output,args.baseline)
