"""Product ROI thresholds for the same seventeen frozen author-layer poses."""
import argparse
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from cloth_reference import EVIDENCE,FROZEN,fixture,rule,write_report
from cloth_visibility import in_region,layers,score
from observe import browser_for
from test_cloth_exposure import player,proposal
from test_creation_chain import capture,read
from verify_head import sheet


def measure(browser,tmp,out,name):
    c=FROZEN['cases'][name];view={'id':'roi','view':c['view'],'width':c['pixels'],'height':c['pixels']};times=rule(name,None)['times']
    ref=player(browser,tmp,name+'-ref',fixture(tmp,name,False));old=player(browser,tmp,name+'-old',fixture(tmp,name,True))
    new=player(browser,tmp,name+'-new',read(EVIDENCE/(name+'.svgrig.json')))
    def observe(page,key):
        _,full=capture(page,tmp/(name+key+'.zip'),view,times)
        masks,rest=layers(page,view,c,times)
        return full,masks,rest
    truth,material,rest=observe(ref,'truth');before,base,_=observe(old,'missing')
    proposal(old,rule(name,None));previous,legacy,_=observe(old,'previous');after,amended,_=observe(new,'repaired')
    frames=[]
    for i,(matrix,refLayers) in enumerate(material):
        inside,front=in_region(view,c['roi'],matrix,material[0][0],rest)
        row={'time':times[i]}
        for label,pictures,masks in [('Missing',before,base),('Previous',previous,legacy),('Inferred',after,amended)]:
            assert masks[i][0]==matrix
            values=score(truth[i],pictures[i],refLayers,masks[i][1],inside,front)
            assert sum(values['displayMismatchByCause'].values())==values['displayMismatch']
            row[label]=values
        frames.append(row)
    summary={}
    for label in ['Missing','Previous','Inferred']:
        peaks={}
        for key in ['displayMismatchFraction','largestConnectedHole','largestConnectedAlphaDeficit']:
            i=max(range(len(times)),key=lambda i:frames[i][label][key]);peaks[key]={'value':frames[i][label][key],'time':times[i]}
        area=peaks['displayMismatchFraction']['value']<=.01
        summary[label]={**peaks,'withinAreaAndBinaryHole':area and peaks['largestConnectedHole']['value']<=4,
                        'withinAreaAndSoftAlphaDeficit':area and peaks['largestConnectedAlphaDeficit']['value']<=4}
    for key in ['displayMismatchFraction','largestConnectedHole']:
        t=summary['Inferred'][key]['time'];i=times.index(t)
        sheet(out/(name+'-'+key+'.png'),[(f'{label} {t:.3f}s',Image.fromarray(seq[i].astype('uint8'))) for label,seq in
             [('Missing',before),('Previous',previous),('Inferred',after),('Author',truth)]],view['width'])
    for p in (ref,old,new):p.close()
    result={'rule':rule(name,'material-bridge'),'view':view,'summary':summary,'frames':frames}
    write_report(out/(name+'-roi.json'),result);print(name,summary,flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);args=p.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for name in FROZEN['cases']:measure(browser,Path(tmp),args.output,name)
