"""Replay existing motion windows. Development regression, not a new blind cohort or a time study."""
import argparse
import hashlib
from contextlib import closing
from pathlib import Path

from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from review_study import read,write,sha
from score_review_motion import measure_playback
from test_export_media import truth_page
from verify_cohort_motion import KEYS

GROUPS=('cohort-5','material-blind-5','material-blind-5b','material-seed-transfer',
        'material-axis-2','anime-parser-2','footwear-context')

# First return a result before any marked point, answer ID or support is available.
PREDICT="""async opts=>{
  const {samplePaints}=await import('studio/structure-pin-sample.mjs');
  const {estimatePin,rankPaints}=await import('studio/structure-pin-suggest.mjs');
  const sample=await samplePaints(studio.snapshot());
  const rows=rankPaints(sample,opts.region);
  function propose(target){
    try{return {target,...estimatePin(sample,target,opts)};}
    catch(e){return {target,error:e.message};}
  }
  window.withMarkedPoint=([x,y])=>propose(sample.byCode.get(sample.codes[y*sample.width+x])?.id);
  return {size:[sample.width,sample.height],rank:rows.map(r=>r.id),
    largest:rows.slice().sort((a,b)=>b.inside-a.inside)[0]?.id,window:propose(rows[0]?.id)};
}"""

BUILD="""async ([options,keys])=>{
  const {documentSession}=await import('studio/model.mjs');
  const doc=documentSession(studio.snapshot()),parameter='registered-sway';
  doc.dispatch({op:'param.set',id:parameter,value:{min:-6,max:6},initial:0});
  const {pinPlan}=await import('studio/structure-pin.mjs');
  doc.dispatch(pinPlan(doc.model,{...options,parameter,reviewer:'agent',note:'已见原稿开发回归'}));
  doc.dispatch({op:'motion-settings',duration:2,loop:true});
  doc.dispatch({op:'track',name:parameter,keys});
  return doc.model;
}"""


def registration(file):
    # Registration hashes for JSON use LF. SVG hashes retain the original bytes.
    return hashlib.sha256(file.read_bytes().replace(b'\r\n',b'\n')).hexdigest()


def cases():
    for group in GROUPS:
        folder=HERE/'examples/holdout'/group
        for author,item in read(folder/'freeze.json')['cases'].items():
            here=folder/author
            source=here/item.get('original','source.svg')
            reference=here/'reference.json'
            if not read(reference).get('motion'):continue
            hashes=item.get('sha256',{})
            assert sha(source)==(item.get('originalSha256') or hashes[source.name]),source
            assert registration(reference)==(item.get('referenceSha256') or hashes[reference.name]),reference
            yield group,author,source,reference


def propose(page,model,ref):
    w,h=ref['rasterSize'];x,y,vw,vh=model['view'];motion=ref['motion']
    def world(p):return [x+vw*p[0]/w,y+vh*p[1]/h]
    inputs={'kind':motion['kind'],'region':world(motion['roi'][:2])+world(motion['roi'][2:])}
    report=page.evaluate(PREDICT,inputs)
    assert report['size']==[w,h]
    plans={'window':report.pop('window')}
    point=motion.get('paintSeed',motion.get('point'))
    if point:plans['point']=page.evaluate('p=>withMarkedPoint(p)',point)
    target=motion['referencePaintId']
    rank=report.pop('rank')
    report.update(inputs,rank=rank.index(target)+1 if target in rank else None,paintCount=len(rank))
    root=world(motion['root'])
    for name,plan in list(plans.items()):plans[name+'Pivot']={**plan,'root':root}
    plans['reference']={'target':target,'root':root,'tip':world(motion['tip'])}
    return report,plans


def create_takes(page,work,plans,kind):
    files={};aliases={}
    for name,plan in plans.items():
        if plan.get('error'):continue
        prior=next((key for key in files if plans[key]==plan),None)
        if prior:
            aliases[name]=prior
            continue
        model=page.evaluate(BUILD,[{**plan,'kind':kind},KEYS])
        file=work/(name+'.json')
        assert model['rig']['skins'][-1]['target']==plan['target']
        write(file,model);files[name]=file
    return files,aliases


def replay(browser,work,ref,files):
    zoom=1024/max(ref['rasterSize'])
    size=[round(v*zoom) for v in ref['rasterSize']]
    box=[round(v*zoom) for v in ref['motion']['roi']]
    def player(file):
        html=file.with_suffix('.html');pack(file,html)
        return truth_page(browser,html,size)
    scores={}
    with closing(player(files['reference'])) as expected:
        for name,file in files.items():
            if name=='reference':continue
            with closing(player(file)) as observed:
                scores[name]=measure_playback(read(file),[observed,expected],size,box)
    return scores


def check(browser,work,group,author,source,reference):
    work.mkdir(parents=True)
    original=work/'source.json';editor=work/'editor.html'
    model=import_project(source);ref=read(reference)
    write(original,model);pack(original,editor,'editor')
    with closing(open_page(browser,editor,(1200,800),False)) as page:
        page.context.set_offline(True)
        report,plans=propose(page,model,ref)
        files,aliases=create_takes(page,work,plans,report['kind'])
    scores=replay(browser,work,ref,files)
    result=dict(group=group,author=author,source=sha(source),registration=registration(reference),browser=browser.version,
                report=report,plans=plans,identical=aliases,projects={k:sha(f) for k,f in files.items()},scores=scores)
    write(work/'result.json',result)
    print(author,report['rank'],[k for k in plans if scores.get(aliases.get(k,k),{}).get('localVisibleMotionPassed')],flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--authors',nargs='+')
    args=parser.parse_args()
    registered=list(cases())
    if args.authors and set(args.authors)-{a for _,a,_,_ in registered}:parser.error('未知的回归作者')
    with sync_playwright() as api,browser_for(api) as browser:
        for group,author,src,reg in registered:
            if args.authors and author not in args.authors:continue
            check(browser,args.output/author,group,author,src,reg)
