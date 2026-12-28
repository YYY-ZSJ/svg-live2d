"""Observe whole-scene ID and material planes against independent author-paint coverage after nested transforms."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from import_svg import import_project
from observe import HERE
from verify_structure import write
from vision_capture import pixels,source_page
from vision_native_orders import PROBE,dominant_ids

FIXTURE='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 68">
<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="9008" x2="9064"><stop stop-color="red" stop-opacity=".45"/><stop offset="1" stop-color="#ff8800" stop-opacity=".9"/></linearGradient>
<radialGradient id="radialStops"><stop stop-color="white"/><stop offset=".29" stop-color="rgba(255,0,0,.95)"/><stop offset=".83" stop-color="#ff0080" stop-opacity=".56"/><stop offset="1" stop-color="red" stop-opacity=".09"/></radialGradient>
<radialGradient id="spot" href="#radialStops" gradientTransform="rotate(19 .5 .5) scale(1 .9)"/></defs>
<rect width="96" height="68" fill="black"/><g transform="translate(-9000 4500)">
<path id="target" fill="url(#g)" d="M9008 -4490 h56 v28 h-56z M9028 -4480 v7 h10 v-7z"/>
<path id="line" d="M9008 -4451 h56" fill="none" stroke-width="5" stroke="url(#g)"/></g>
<ellipse id="spotPaint" cx="80" cy="27" rx="11" ry="15" fill="url(#spot)"/>
<rect x="44" y="7" width="5" height="56" fill="black"/></svg>'''
FIXTURE_PAINTS=['target','line','spotPaint']


def measure(project,view,side,probe,target,style_reference):
    with source_page(project,view,side,offline=True,white_background=False) as (page,w,h):
        if style_reference:
            # Source gradient and stroke are opaque colors throughout. Changing their RGB alone
            # preserves fill/stroke opacity, clip, source geometry and all foreground paints.
            white_black="""([id,rgb])=>{const n=document.getElementById(id);for(const k of ['fill','stroke'])n.style.setProperty(k,rgb,'important')}"""
            page.evaluate(white_black,[target,'black']);dark=pixels(page).astype(int)
            page.evaluate(white_black,[target,'white']);bright=pixels(page).astype(int)
            expected=np.median(bright-dark,axis=2).clip(0,255)
        else:
            page.evaluate("ids=>ids.forEach(id=>document.getElementById(id).style.setProperty('display','none','important'))",
                          [p for p in FIXTURE_PAINTS if p!=target])
            expected=pixels(page)[:,:,0].astype(int)
    with source_page(project,view,side,offline=True,white_background=False) as (page,w,h):
        table={p['code']:p['id'] for p in page.evaluate(probe)};code=next(k for k,v in table.items() if v==target)
        page.evaluate('()=>nativePaint.contributors([])');base=pixels(page)[:,:,0].astype(int)
        page.evaluate('id=>nativePaint.contributors([[id]])',target)
        observed=pixels(page)[:,:,0].astype(int)-base
        codes=dominant_ids(page,h,w,table)
    error=np.abs(observed-expected);solid=expected>=212
    return {'target':target,'size':[w,h],'independentPixelsAbove32':int((expected>32).sum()),
            'contributionMax':int(error.max()),'contributionOver2':int((error>2).sum()),
            'dominantInterior':int(solid.sum()),'missedInterior':int(np.count_nonzero(solid&(codes!=code)))}


def run(out,prior):
    probe=PROBE if not prior else subprocess.check_output(['git','show',prior+':studio/structure-native-probe.js'],cwd=HERE).decode()
    with tempfile.TemporaryDirectory() as directory:
        work=Path(directory);source=work/'gradient.svg';source.write_text(FIXTURE,'utf8')
        real=HERE/'examples/continuation-evidence/semantic-contacts/schoolgirl.svg'
        reports=[]
        for src,side,targets in [(source,192,FIXTURE_PAINTS),(real,640,['path12691'])]:
            model=import_project(src);project=work/(src.stem+'.json');write(project,model)
            for target in targets:
                row=measure(project,model['view'],side,probe,target,src==real)
                row['sourceSha256']=hashlib.sha256(src.read_bytes()).hexdigest();reports.append(row)
    print(json.dumps(reports));out.parent.mkdir(parents=True,exist_ok=True)
    write(out,{'probeRevision':prior,'probeSha256':hashlib.sha256(probe.replace('\r\n','\n').encode()).hexdigest(),'cases':reports})
    if not prior:
        assert all(r['dominantInterior'] and r['missedInterior']==0 and r['contributionOver2']==0 for r in reports)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('out',type=Path)
    parser.add_argument('--prior-probe',help='固定旧提交，从同一视角记录此前失败')
    args=parser.parse_args();run(args.out,args.prior_probe)
