"""Read the frozen third author's refusal and the preparation error without modifying its first result."""
import argparse
import json
import tempfile
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
from cloth_reference import fixture,rule,write_report
from cloth_visibility import in_region
from observe import browser_for
from test_cloth_contour import path_d
from test_cloth_exposure import player
from test_creation_chain import capture
from test_cloth_transfer import ROOT,NAME,read

def node(tree,id_):
    if tree[1].get('id')==id_:return tree
    for c in tree[2:]:
        if isinstance(c,list):
            hit=node(c,id_)
            if hit:return hit

def observe_witness(page,spec):
    return page.evaluate("""async rule=>{
      const {openExportFrame}=await import('studio/export-frame.mjs'),{sampleAlpha,foregroundNeighbors,relativeSpace}=await import('studio/exposure-render.mjs');
      const {exposureGrid,classifyExposure}=await import('studio/exposure-grid.mjs');
      const {contourCandidates}=await import('studio/exposure-contour.mjs');
      const model=studio.snapshot(),grid=exposureGrid(rule),frame=await openExportFrame(model,{});
      try{
        frame.render(0);const svg=frame.svg,back=svg.getElementById(rule.back),f=svg.getElementById(rule.front),material=svg.getElementById(rule.material),m=relativeSpace(material,back);
        const alpha=(targets,exclude=[],footprint=[])=>sampleAlpha(svg,back,grid,targets,exclude,false,null,footprint);
        const neutral=await alpha([f]),missing=new Uint8Array(grid.w*grid.h),others=new Uint8Array(missing.length),seen=new Uint8Array(missing.length);
        for(const time of rule.times){
          frame.render(time);const later=foregroundNeighbors(svg,back).filter(s=>s!==f);
          const a=await alpha([f]),b=await alpha([back],[],[rule.material]),z=await alpha(later,[f]);
          classifyExposure(grid,neutral,a,b,z,null,missing);
          for(let i=0;i<missing.length;i++)if(neutral[i]>=254&&a[i]<=4){seen[i]=1;if(z[i]<251)others[i]=1;}
        }
        const ctx=document.createElement('canvas').getContext('2d'),original=material.getAttribute('d'),old=new Path2D(original),fill=getComputedStyle(material).fillRule;
        const rows=[];
        for(const choice of contourCandidates(original,rule.roi,m,grid.step)){
          const results={added:0,removed:0,originalFrontUnder254:0,outside:0,actuallyMissing:0,neverFrontLeaves:0,alwaysOtherForeground:0};
          const p=new Path2D(choice.d);
          for(let i=0;i<missing.length;i++){
            const x=grid.x+(i%grid.w+.5)*grid.step,y=grid.y+(Math.floor(i/grid.w)+.5)*grid.step,
              px=m[0]*x+m[2]*y+m[4],py=m[1]*x+m[3]*y+m[5],
              before=ctx.isPointInPath(old,px,py,fill),after=ctx.isPointInPath(p,px,py,fill);
            if(before===after)continue;if(before){results.removed++;continue;}
            results.added++;if(neutral[i]<254)results.originalFrontUnder254++;
            if(!grid.inside[i])results.outside++;if(missing[i])results.actuallyMissing++;
            if(!seen[i])results.neverFrontLeaves++;else if(!others[i])results.alwaysOtherForeground++;
          }
          const {d,...parameters}=choice;rows.push({parameters,results});
        }
        frame.render(0);return {candidates:rows,backToStage:relativeSpace(svg,back),missingUnion:missing.reduce((a,b)=>a+b,0)};
      }finally{frame.close();}
    }""",spec)

def audit(browser,tmp,out):
    c=read(ROOT/'freeze.json')['case']
    def build(name,damaged):
        return fixture(tmp,NAME,damaged,case=c,asset_root=ROOT,damaged_paths=ROOT/'damaged-paths.json')
    author=build('source',False);raw=build('damage',True)
    view={'id':'whole','view':raw['view'],'width':round(raw['view'][2]),'height':round(raw['view'][3])}
    src=player(browser,tmp,'source',author);_,orig=capture(src,tmp/'src.zip',view,[0]);src.close()
    missing=player(browser,tmp,'case',raw);evidence=observe_witness(missing,rule(NAME,'material-contour',c));missing.close()
    bounds=evidence['backToStage'];inside,_=in_region(view,c['roi'],bounds,bounds,np.full(orig[0].shape[:2],255))
    causes={}
    for condition,remove in [('fill only',[c['material']]),('outline only',c['pairedOutlines']),('both',[c['material'],*c['pairedOutlines']])]:
        m=build(condition,False)
        for id_ in remove:node(m['source']['svg'],id_)[1]['d']=path_d(raw['source']['svg'],id_)
        page=player(browser,tmp,condition,m);_,paint=capture(page,tmp/(condition+'.zip'),view,[0]);page.close()
        dif=np.abs(paint[0].astype(float)-orig[0]).max(axis=2)
        causes[condition]={'changedInRegisteredRegion':int(np.sum((dif>0)&inside)),'over8InRegisteredRegion':int(np.sum((dif>8)&inside)),
                           'over8Elsewhere':int(np.sum((dif>8)&~inside)),'maxInRegisteredRegion':float(dif[inside].max())}
    write_report(out,{'inputOnlyWitnesses':evidence,'evaluationOnlyNeutralAttribution':causes})
    print(json.dumps({'witnesses':evidence['candidates'],'causes':causes},ensure_ascii=False))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);dest=p.parse_args().output
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:audit(browser,Path(tmp),dest)
