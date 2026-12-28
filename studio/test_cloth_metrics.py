"""Product ROI thresholds for the same seventeen frozen author-layer poses."""
import argparse
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from cloth_reference import EVIDENCE,FROZEN,fixture,rule,write_report
from cloth_visibility import in_region,layers,score
from observe import browser_for
from test_cloth_exposure import player,proposal,evidence_movie
from test_creation_chain import capture,read
from verify_head import sheet


def peak_scores(times,frames,label):
    peaks={}
    for key in ['displayMismatchFraction','largestConnectedHole','largestConnectedAlphaDeficit']:
        i=max(range(len(times)),key=lambda i:frames[i][label][key]);peaks[key]={'value':frames[i][label][key],'time':times[i]}
    area=peaks['displayMismatchFraction']['value']<=.01
    return {**peaks,'withinAreaAndBinaryHole':area and peaks['largestConnectedHole']['value']<=4,
                    'withinAreaAndSoftAlphaDeficit':area and peaks['largestConnectedAlphaDeficit']['value']<=4}


def measure(browser,tmp,out,name,contour=None,*,case=None,make=None):
    c=case or FROZEN['cases'][name];view={'id':'roi','view':c['view'],'width':c['pixels'],'height':c['pixels']};times=rule(name,None,c)['times']
    source=make or (lambda missing:fixture(tmp,name,missing))
    ref=player(browser,tmp,name+'-ref',source(False));old=player(browser,tmp,name+'-old',source(True))
    new=player(browser,tmp,name+'-new',source(True) if make else read(EVIDENCE/(name+'.svgrig.json')))
    if make:proposal(new,rule(name,'material-bridge',c))
    def observe(page,key):
        _,full=capture(page,tmp/(name+key+'.zip'),view,times)
        masks,rest=layers(page,view,c,times)
        return full,masks,rest
    truth,material,rest=observe(ref,'truth');before,base,_=observe(old,'missing')
    proposal(old,rule(name,None,c));previous,legacy,_=observe(old,'previous');after,amended,_=observe(new,'repaired')
    conditions=[('Missing',before,base),('Previous',previous,legacy),('Inferred',after,amended)]
    if contour:
        extra=player(browser,tmp,name+'-contour',contour);frames,masks,_=observe(extra,'contour');extra.close()
        conditions.append(('NativeContour',frames,masks))
    frames=[]
    for i,(matrix,refLayers) in enumerate(material):
        inside,front=in_region(view,c['roi'],matrix,material[0][0],rest)
        row={'time':times[i]}
        for label,pictures,masks in conditions:
            assert masks[i][0]==matrix
            values=score(truth[i],pictures[i],refLayers,masks[i][1],inside,front)
            assert sum(values['displayMismatchByCause'].values())==values['displayMismatch']
            row[label]=values
        frames.append(row)
    summary={}
    for label,_,_ in conditions:
        summary[label]=peak_scores(times,frames,label)
    for key in ['displayMismatchFraction','largestConnectedHole']:
        t=summary['Inferred'][key]['time'];i=times.index(t)
        gallery=[(label,seq) for label,seq,_ in conditions]+[('Author',truth)]
        sheet(out/(name+'-'+key+'.png'),[(f'{label} {t:.3f}s',Image.fromarray(seq[i].astype('uint8'))) for label,seq in gallery],view['width'])
    if contour:evidence_movie(out/(name+'-motion.mp4'),[before,after,conditions[-1][1],truth],FROZEN['motion']['fps'])
    for p in (ref,old,new):p.close()
    result={'rule':rule(name,'material-bridge',c),'view':view,'summary':summary,'frames':frames}
    write_report(out/(name+'-roi.json'),result);print(name,summary,flush=True)
    return result


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);args=p.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        for name in FROZEN['cases']:measure(browser,Path(tmp),args.output,name)
