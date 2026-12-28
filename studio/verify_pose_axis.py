"""Development regression on existing authors. The generated second drawing uses the registered pivot."""
import argparse
import math
from contextlib import closing
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from review_study import read,write,sha
from verify_pin_suggestions import cases,create_takes,registration,replay

# Construct a second drawing with browser SVG transforms. Supply only the two
# SVG trees to the estimator. No target, root, motion settings, or agent notes.
DRAFT="""async ([target,[x,y],angle])=>{
  const {svgXml}=await import('studio/document-read.mjs');
  const {source}=studio.snapshot();
  const root=new DOMParser().parseFromString(svgXml(source.svg),'image/svg+xml').documentElement;
  const node=root.getElementById(target);
  function local(n){
    const t=n.transform?.baseVal.consolidate();
    return t?DOMMatrix.fromMatrix(t.matrix):new DOMMatrix();
  }
  let parent=new DOMMatrix();
  for(let g=node.parentElement;g;g=g.parentElement)parent=local(g).multiply(parent);
  const rotation=new DOMMatrix().translate(x,y).rotate(angle).translate(-x,-y);
  const m=parent.inverse().multiply(rotation).multiply(parent).multiply(local(node));
  node.setAttribute('transform','matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].map(n=>n.toFixed(8)).join(' ')+')');
  return new XMLSerializer().serializeToString(root);
}"""
PREDICT="""async text=>{
  const {importSvgFile}=await import('studio/import-browser.mjs');
  const next=await importSvgFile(new File([text],'second.svg',{type:'image/svg+xml'}));
  const start=performance.now();
  try{return {...studio.poseAxis(next),milliseconds:performance.now()-start};}
  catch(e){return {error:e.message};}
}"""


def check(browser,work,group,author,source,registration_file,measure):
    work.mkdir(parents=True)
    model=import_project(source)
    ref=read(registration_file)
    motion=ref['motion']
    x,y,vw,vh=model['view']
    w,h=ref['rasterSize']
    def world(p):return [x+vw*p[0]/w,y+vh*p[1]/h]
    reference=dict(target=motion['referencePaintId'],root=world(motion['root']),tip=world(motion['tip']))
    angle=-13.25
    original=work/'source.json';editor=work/'editor.html'
    write(original,model);pack(original,editor,'editor')
    with closing(open_page(browser,editor,(1200,800),False)) as page:
        page.context.set_offline(True)
        draft=page.evaluate(DRAFT,[reference['target'],reference['root'],angle])
        posed=work/'posed.svg'
        posed.write_text(draft,encoding='utf8',newline='\n')
        fit=page.evaluate(PREDICT,draft)
        result=dict(group=group,author=author,source=sha(source),registration=registration(registration_file),
                    browser=browser.version,posed=sha(posed),reference=reference,angle=angle,fit=fit)
        if 'error' not in fit:
            result.update(sameTarget=fit['targets']==[reference['target']],
                          rootError=math.dist(fit['root'],reference['root']),angleError=abs(fit['angle']-angle))
            plan=dict(target=fit['targets'][0],targets=fit['targets'],root=fit['root'],tip=fit['tip'],angle=fit['angle'])
            files,_=create_takes(page,work,dict(pose=plan,reference=reference),motion['kind'])
            result['projects']={k:sha(f) for k,f in files.items()}
    if measure and 'projects' in result:
        result['score']=replay(browser,work,ref,files)['pose']
    write(work/'result.json',result)
    print(author,fit.get('error',result.get('rootError')),result.get('score',{}).get('localVisibleMotionPassed'),flush=True)
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--authors',nargs='+')
    parser.add_argument('--geometry-only',action='store_true')
    args=parser.parse_args()
    records=list(cases())
    if args.authors and set(args.authors)-{a for _,a,_,_ in records}:parser.error('未知的回归作者')
    summary=[]
    with sync_playwright() as api,browser_for(api) as browser:
        for group,author,src,reg in records:
            if args.authors and author not in args.authors:continue
            summary.append(check(browser,args.output/author,group,author,src,reg,not args.geometry_only))
    write(args.output/'scores.json',summary)
    assert all(v.get('sameTarget') and (args.geometry_only or v['score']['localVisibleMotionPassed']) for v in summary)
