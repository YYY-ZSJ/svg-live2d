"""Replay the previous curve writer and the current writer in an otherwise identical offline player."""
import argparse
import base64
import json
import re
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack
from verify_ink_companions import rgb
from verify_skin_regions import CASE, configure, contrast


BASELINE='71e7e25f1ef493d03bdeeca65b400fd9981cdcda'
MODULE='studio/mesh-bezier.mjs'


def historical_player(entry,output):
    data=subprocess.check_output(['git','show',BASELINE+':'+MODULE],cwd=HERE.parent).decode('utf8')
    data=re.sub(r"(from\s*['\"])\./",r'\1studio/',data)
    html=entry.read_text('utf8');tag=re.search(r'<script type="importmap">(.+?)</script>',html,re.S)
    mapping=json.loads(tag.group(1))
    mapping['imports'][MODULE]='data:text/javascript;base64,'+base64.b64encode(data.encode('utf8')).decode('ascii')
    output.write_text(html[:tag.start(1)]+json.dumps(mapping)+html[tag.end(1):],'utf8')


def run(out):
    case=json.loads(CASE.read_bytes());source=(CASE.parent/case['source']).resolve()
    report={}
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        work=Path(folder);_,bound,_=configure(work,case,source);new=work/'current.html';old=work/'original-writer.html'
        pack(bound,new);historical_player(new,old);size=tuple(case['rasterSize'])
        for name,entry in [('historical',old),('current',new)]:
            page=open_page(browser,entry,size);page.evaluate('studio.seek(0)');rest=rgb(page);rows=[]
            for time,inactive in [(.25,case['zones'][1]),(.75,case['zones'][0])]:
                pose=page.evaluate('t=>studio.seek(t).pose',time);image=rgb(page)
                rows.append({'time':time,'pose':pose,'fixedBody':contrast(image,rest,case['protected']),
                             'inactiveFoot':contrast(image,rest,inactive['footROI'])})
            report[name]=rows;page.close()
    assert all(a['fixedBody']['pixelsGt8']>b['fixedBody']['pixelsGt8'] for a,b in zip(report['historical'],report['current']))
    report.update(module=MODULE,baselineRevision=BASELINE,dimensions=size)
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n','utf8',newline='\n')


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);run(ap.parse_args().output)
