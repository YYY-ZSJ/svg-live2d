"""Check a transparent three-layer span, a moving middle drawing, a holed curve and invalidated coverage."""
import argparse
import json
from pathlib import Path
import tempfile

import numpy as np
from playwright.sync_api import sync_playwright

from crossing_coverage import measure
from hair_fork_metrics import premul
from import_svg import import_project
from observe import browser_for,pack
from review_study import write
from test_export_media import truth_page
from test_hair_fork_authored import capture
from verify_structure import command

SIZE=(240,160)
ART="""<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160" id="drawing">
<defs><linearGradient id="ink"><stop stop-color="#403274"/><stop offset="1" stop-color="#a2cafa"/></linearGradient>
<clipPath id="window"><path id="edge" clip-rule="evenodd" d="M38 29 Q111 5 194 31 L182 108 Q103 140 33 105Z M91 57V84H137V57Z"/></clipPath></defs>
<style>#hill > .edge{fill:url(#ink);stroke:#886098;stroke-width:3}</style>
<g id="turn" transform="translate(9 5) rotate(-4 100 60)"><g id="hill">
<path id="blue" class="edge" opacity=".7" d="M20 48Q96 12 201 57L195 107Q105 67 26 115Z"/>
<g id="middle" opacity=".6"><ellipse cx="112" cy="80" rx="65" ry="21" fill="#f6cf74"/><path d="M51 80Q100 45 162 73" fill="none" stroke="white" stroke-width="3"/></g>
<path id="red" opacity=".66" fill="#a53e66" d="M30 105Q100 -2 205 91L192 107Q110 32 39 118Z"/>
</g></g></svg>"""


def prepare(tmp):
    source=tmp/'source.svg';source.write_text(ART,encoding='utf8')
    m=import_project(source);m['rig']['parameters']={k:{'min':0,'max':1} for k in ('t','offset')}
    m['rig']['forms']=[{'id':target+'-move','target':target,'axes':[{'parameter':axis,'keys':[0,1]}],
                        'keys':[{'at':[1],'value':{'move':move}}]} for target,axis,move in [('middle','t',[12,-6]),('hill','offset',[6,2])]]
    r={'id':'curve','parent':'hill','lower':'blue','upper':'red','stencil':'window','parameter':'t','range':[.25,1]}
    m['rig']['crossings']=[r];m['pose']={'t':0,'offset':0}
    m['animation']={'duration':2,'loop':True,'tracks':{'t':[[0,0,'linear'],[1,1,'linear'],[2,0]]}}
    file=tmp/'case.json';write(file,m)
    cache=measure(file,'curve',*SIZE);command(file,[{'op':'crossing.coverage','id':'curve','value':cache}])
    return source,file,cache


def original(browser,source):
    pages=[browser.new_page(viewport=dict(zip(('width','height'),SIZE))) for _ in range(3)]
    for pg in pages:pg.goto(source.as_uri())
    pages[1].evaluate("""()=>{const n=document.getElementById('hill'),a=document.getElementById('blue'),b=document.getElementById('red');a.before(b);n.append(a)}""")
    pages[2].evaluate("""()=>{const s=document.documentElement,e=document.getElementById('edge').cloneNode(true),p=document.getElementById('hill');
      const m=s.getScreenCTM().inverse().multiply(p.getScreenCTM());e.setAttribute('transform','matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')');
      e.setAttribute('fill-rule','evenodd');s.replaceChildren(e)}""")
    matte=pages.pop();alpha=np.asarray(capture(matte))[:,:,3:]/255;matte.close()
    return pages,alpha


def verify(browser,tmp,source,file,cache,out):
    native,alpha=original(browser,source);html=tmp/'rig.html';pack(file,html);pg=truth_page(browser,html,SIZE)
    peak=0;over=0;visible=0;hole=0
    for frame in [*range(49),36,12,0]:
        t=frame/24;v=min(t,2-t)
        for view in native:view.evaluate("p=>document.getElementById('middle').setAttribute('transform','translate('+p*12+' '+(-p*6)+')')",v)
        normal,swapped=[premul(capture(view)) for view in native];reference=normal*(1-alpha)+swapped*alpha if v>=.25 else normal
        st=pg.evaluate('t=>renderTruth(t)',t);assert st['crossingCoverage']==({'curve':'registered-pixels'} if v>=.25 else {})
        actual=premul(capture(pg));e=abs(actual-np.rint(reference)).max(2)
        peak=max(peak,int(np.ceil(e.max())));over=max(over,int((e>8).sum()))
        if frame==24:
            visible=int((abs(reference-normal).max(2)>8).sum());hole=int(((alpha[:,:,0]==0)&(abs(normal-swapped).max(2)>8)).sum())
    assert visible>100 and hole>100
    # Keep the source fingerprint unchanged while a parent moves. The pixel-grid transform has to invalidate.
    data=json.loads(file.read_bytes());data['pose']['offset']=1;offset=tmp/'offset.json';write(offset,data)
    pack(offset,tmp/'offset.html');other=truth_page(browser,tmp/'offset.html',SIZE)
    assert other.evaluate('renderTruth(1).crossingCoverage.curve')=='vector'
    # A native curve edit invalidates a historical cache even if the output size and parent matrix still match.
    command(file,[{'op':'point','id':'edge','index':0,'x':41,'y':29}])
    pack(file,tmp/'edited.html');edited=truth_page(browser,tmp/'edited.html',SIZE)
    assert edited.evaluate('renderTruth(1).crossingCoverage.curve')=='vector'
    for q in [pg,other,edited,*native]:q.close()
    result={'size':SIZE,'registeredFrames':49,'extraFrames':[36,12,0],'peakPremultipliedChannel':peak,'maxPixelsOver8':over,
            'orderedPixels':visible,'excludedOverlapsIncludingHole':hole,'sourceEditAndParentMotionFallback':True,'runs':len(cache['runs'])}
    write(out,result);print(result);assert peak<=4 and over==0,result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);a=p.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        tmp=Path(folder);src,file,cache=prepare(tmp)
        with sync_playwright() as api,browser_for(api) as b:verify(b,tmp,src,file,cache,a.output)
