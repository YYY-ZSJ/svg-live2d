"""Compare the direct skin's gradient, stroke, mask and fold fallbacks with explicit SVG sampling."""
import argparse
import json
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for, open_page, pack
from verify_ink_companions import rgb
from verify_structure import command, write


ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 70">
<defs><linearGradient id="ink"><stop stop-color="#d54b31"/><stop offset="1" stop-color="#545ac8"/></linearGradient>
<mask id="cut"><path fill="white" d="M0 0h100v70H0z"/><circle cx="63" cy="37" r="3"/></mask></defs>
<g id="cloth"><path id="face" fill="#569bbc" d="M6 21C24 12 69 18 89 23L91 50Q55 60 8 52Z"/></g></svg>'''
CASES={'gradient':('style','face','fill','url(#ink)'),'stroke':('style','face','stroke','#d8774f'),
       'mask':('attr','cloth','mask','url(#cut)'),'fold':None}


def cases(tmp,browser):
    art=tmp/'source.svg';art.write_text(ART,'utf8')
    table={}
    for kind,edit in CASES.items():
        pages={}
        for render in ['path','sample']:
            file=tmp/(kind+'-'+render+'.json');write(file,import_project(art))
            cmds=[{'op':'param.set','id':'tilt','value':{'min':-130,'max':130},'initial':0},
                  {'op':'skeleton.set','value':{'id':'stay','x':0,'y':0,'angle':0,'length':10}},
                  {'op':'skeleton.set','value':{'id':'move','x':55,'y':30,'angle':0,'length':16,
                                                'drivers':{'angle':[{'parameter':'tilt','gain':1}]}}}]
            if edit:
                op,id_,name,value=edit;cmds.append({'op':op,'id':id_,'name':name,'value':value})
            cmds.append({'op':'skin.bindRegions','id':'cloth','target':'cloth','fixedBone':'stay','render':render,
                         'regions':[{'bone':'move','box':[51,22,87,50],'margin':9}],'note':'独立回退验收夹具'})
            command(file,cmds);html=file.with_suffix('.html');pack(file,html)
            pages[render]=open_page(browser,html,(200,140))
        angle=115 if kind=='fold' else 6
        diag=[p.evaluate('v=>studio.preview({tilt:v}).modeling',angle) for p in pages.values()]
        reason=diag[0]['meshes']['cloth']['rendering']
        assert reason['method']=='svg-sampling' and ('fold'!=kind or diag[0]['folded']['cloth'])
        assert np.array_equal(*[rgb(p) for p in pages.values()])
        for p in pages.values():p.close()
        table[kind]={'atDegrees':angle,**reason,'folds':len(diag[0]['folded'].get('cloth',[])),'vsExplicitSamplingMaxRGB':0}
    return table


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('output',type=Path);out=ap.parse_args().output
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as b:
        result=cases(Path(folder),b);out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n','utf8',newline='\n');print(result)
