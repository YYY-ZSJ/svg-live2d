"""Compare a missing cloth contour against its complete authored layer across a local order reversal."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

from cloth_reference import FROZEN,fixture,rule,write_report
from observe import browser_for
from test_cloth_exposure import confirm_in_panel,player,evidence_movie
from test_cloth_paint_frame import difference, index
from test_cloth_pattern import TIMES, VIEW, historical, report, spec, swatch
from test_creation_chain import capture, dispatch
from verify_head import sheet

CASES=('covered','visible','opaque-at-rest','narrow-window','pair','mesh','offset-mesh','rotated-mesh',
       'reversed-default','authored-use','separate-group','sleeve')
ACCEPT={'visible','pair','mesh','offset-mesh','reversed-default','separate-group','sleeve'}


def scene(tmp,name,damaged):
    if name=='sleeve':
        model=fixture(tmp,'sleeve',damaged);nodes=index(model['source']['svg']);owner=nodes['g5313']
        owner.insert(owner.index(nodes['reviewed-garment'])+1,['path',{'id':'shield','d':'M127 241H145V257H127Z','fill':'#496d75'}])
        defs=next(n for n in model['source']['svg'][2:] if isinstance(n,list) and n[0]=='defs')
        defs.append(['clipPath',{'id':'crossing-local'},['path',{'id':'crossing-boundary','d':'M126 239Q135 235 145 240V259H126Z'}]])
        model['rig']['crossings']=[{'id':'local-order','parameter':'slide','range':[.05,1],'parent':'g5313',
                                  'lower':'reviewed-garment','upper':'shield','stencil':'crossing-local'}]
        shield_fade(model)
        return model
    model=swatch(tmp,'gradient',damaged)
    nodes=index(model['source']['svg']);owner=nodes['sewing']
    shield=['path',{'id':'shield','fill':'#496d75','d':'M32 27H94V94H32Z'}]
    after = name!='covered'
    owner.insert(owner.index(nodes['reviewed-garment'])+(1 if after else 0),shield)
    lower,upper=('reviewed-garment','shield') if after else ('shield','reviewed-garment')
    shape=('M56 51Q59 48 62 52V57Q59 61 56 57Z' if name=='narrow-window' else 'M29 28Q62 14 91 31V87Q60 101 29 88Z')
    defs=next(n for n in model['source']['svg'][2:] if isinstance(n,list) and n[0]=='defs')
    defs.append(['clipPath',{'id':'crossing-local'},['path',{'id':'crossing-boundary','d':shape}]])
    crossing={'id':'local-order','parameter':'slide','range':[.05,1],'parent':'sewing','lower':lower,'upper':upper}
    if name=='pair':crossing['region']=[27,23,73,68]
    else:crossing['stencil']='crossing-local'
    model['rig']['crossings']=[crossing]
    if name!='opaque-at-rest':
        shield_fade(model)
    if name in ('mesh','offset-mesh','rotated-mesh'):
        vertices=[[x,y] for y in (24,55,96) for x in (10,61,123)]
        triangles=[[0,1,4],[0,4,3],[1,2,5],[1,5,4],[3,4,7],[3,7,6],[4,5,8],[4,8,7]]
        model['rig']['skins']=[{'id':'cloth-surface','target':'reviewed-garment','mesh':{'vertices':vertices,'triangles':triangles}}]
        model['rig']['forms'][0]['keys'][0]['value']['offsets']=[[4,-3] if i==4 else [0,0] for i in range(9)]
    if name in ('offset-mesh','rotated-mesh'):
        model['view']=[-37,18,225,130];owner[1]['transform']='translate(9 1)'+(' rotate(5 62 56)' if name=='rotated-mesh' else '')
    if name=='reversed-default':
        front=nodes['moving-detail'];owner.remove(front);owner.insert(owner.index(nodes['reviewed-garment']),front)
        shield[1]['display']='none'
        crossing.update({'lower':'moving-detail','upper':'reviewed-garment','range':[0,.65]})
    if name=='authored-use':
        model['source']['svg'].append(['use',{'href':'#reviewed-garment','x':'95','opacity':'.5'}])
    if name=='separate-group':
        shield[1]['display']='none'
        owner.append(['g',{'id':'badges'},['circle',{'id':'badge-a','cx':'135','cy':'19','r':'4'}],
                                     ['circle',{'id':'badge-b','cx':'132','cy':'17','r':'4'}]])
        crossing.update({'parent':'badges','lower':'badge-a','upper':'badge-b'})
    return model


def shield_fade(model):
    model['rig']['forms'].append({'id':'shield-appear','target':'shield','axes':[{'parameter':'slide','keys':[0,.04,1]}],
                                  'keys':[{'at':[0],'value':{'opacity':0}}]})


def compare_interior(page,point):
    return page.evaluate("""async point=>{
      const {openExportFrame}=await import('studio/export-frame.mjs'),{viewOfBack,sampleComposite}=await import('studio/exposure-render.mjs');
      const {posedSurfacePoint}=await import('studio/exposure-mesh.mjs'),m=studio.snapshot();
      const frame=await openExportFrame(m,{readPixels:true,width:Math.round(m.view[2]*3),height:Math.round(m.view[3]*3)}),rows=[];
      const svg=frame.svg,back=svg.getElementById('reviewed-garment');
      try{for(const time of [0,.5,1,1.5,2]){
        const grid={x:point[0]-.0625,y:point[1]-.0625,w:1,h:1,step:.125},obs=frame.render(time,null,true);
        const {surface}=viewOfBack(back,obs,grid),m=obs.modeling.meshes[back.id]?.surfaceMap;
        const px=m?new DOMPoint(...posedSurfacePoint(m,point)).matrixTransform(svg.getScreenCTM()):new DOMPoint(...point).matrixTransform(back.getScreenCTM());
        const local=Array.from(await sampleComposite(svg,back,grid,surface));
        const display=Array.from((await frame.pixels(time)).getContext('2d').getImageData(Math.floor(px.x),Math.floor(px.y),1,1).data);
        rows.push({time,pixel:[px.x,px.y],local,display,error:Math.max(...local.map((v,i)=>Math.abs(v-display[i])))});
      }return rows;}finally{frame.close()}
    }""",point)


def trial(browser,tmp,out,name,baseline):
    missing=scene(tmp,name,True);complete=scene(tmp,name,False);specification=spec(False);view=VIEW;point=[60,55]
    if name=='sleeve':
        c=FROZEN['cases']['sleeve'];specification=rule('sleeve','material-contour');point=[135.38,248.74]
        view={'id':'sleeve','view':c['view'],'width':c['pixels'],'height':c['pixels']}
    broken=player(browser,tmp,name+'-missing',missing,'editor' if name=='visible' and not baseline else 'player')
    truth=player(browser,tmp,name+'-complete',complete)
    candidate=report(broken,specification)
    _,old=capture(broken,tmp/'old.zip',view,TIMES);_,expected=capture(truth,tmp/'reference.zip',view,TIMES)
    before=[difference(a,b) for a,b in zip(old,expected)]
    accepted=bool(candidate.get('proposal'))
    runner=broken.evaluate("""async()=>{const {openExportFrame}=await import('studio/export-frame.mjs'),v=await openExportFrame(studio.snapshot(),{});
          try{return [0,.5,1,2].map(t=>{const obs=v.render(t);const r=v.svg.ownerSVGElement;
            return {t,root:r?.getAttribute('data-studio-viewport-crossing'),rules:obs.crossings,mode:obs.crossingCoverage,
                    otherOpacity:getComputedStyle(v.svg.getElementById('shield')).opacity}});}finally{v.close()}}""")
    fixture_data=[missing['source']['svg'],missing['rig'],missing['animation'],missing['view'],specification]
    fingerprint=hashlib.sha256(json.dumps(fixture_data,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    result={'candidate':accepted,'reason':candidate.get('withheld'),'missingToComplete':before,'orderAtPoses':runner,
            'importedSvgSha256':missing['source']['sha256'],'evaluatedFixtureSha256':fingerprint}
    if baseline:
        if name in ('covered','visible'):sheet(out/(name+'-gap.png'),[(label,Image.fromarray(a[8].astype('uint8'))) for label,a in [('Missing',old),('Complete',expected)]],view['width'])
    else:
        assert accepted==(name in ACCEPT),(name,candidate.get('withheld'),candidate.get('transmission'),max(row['pixelsOver8'] for row in before))
        result['proof']=candidate.get('transmission')
        interior=compare_interior(truth,point);result['localAgainstOutputPixels']=interior
        assert max(s['error'] for s in interior)<=5,(name,interior)
        result['neutralCheck']=candidate.get('fullRestCheck')
        if name=='separate-group':assert result['proof'] is None
        if accepted:
            if name=='visible':
                message=confirm_in_panel(broken,specification);assert '切换绘序' in message
            else:
                dispatch(broken,{'op':'exposure.apply','candidate':candidate,'note':'Confirm the locally exposed source cloth against the final draw order'})
            applied=broken.evaluate('studio.snapshot()');reopen=player(browser,tmp,name+'-reopen',applied)
            _,new=capture(reopen,tmp/'new.zip',view,TIMES)
            scores=[difference(a,b) for a,b in zip(new,expected)]
            assert all(s['max']<=(1 if name=='sleeve' else 0) for s in scores)
            result['afterReopen']=scores
            dispatch(broken,{'op':'exposure.remove','id':specification['id']})
            assert broken.evaluate('studio.snapshot().source.svg')==missing['source']['svg']
            dispatch(broken,{'op':'undo'})
            assert broken.evaluate('studio.snapshot().exposures')==applied['exposures']
            if name=='visible':
                write_report(out/'missing.svgrig.json',missing);write_report(out/'repaired.svgrig.json',applied);write_report(out/'rule.json',specification)
                sheet(out/'visible-peak.png',[(label,Image.fromarray(a[8].astype('uint8'))) for label,a in [('Missing',old),('Repair',new),('Complete source',expected)]],view['width'])
                evidence_movie(out/'visible-motion.mp4',[old,new,expected],8)
            if name=='sleeve':
                sheet(out/'sleeve-peak.png',[(label,Image.fromarray(a[8].astype('uint8'))) for label,a in [('Missing',old),('Repair',new),('Complete source',expected)]],view['width'])
            reopen.close()
    broken.close();truth.close()
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--baseline',action='store_true');parser.add_argument('--baseline-revision');parser.add_argument('--case',choices=CASES,nargs='+')
    arg=parser.parse_args();out=arg.output.resolve();out.mkdir(parents=True,exist_ok=True)
    if arg.baseline_revision:historical(arg.baseline_revision,out,__file__);raise SystemExit(0)
    with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
        data={}
        for name in arg.case or CASES:
            got=trial(browser,Path(work),out,name,arg.baseline);data[name]=got
            print(name,got['candidate'],got['reason'],max(row['pixelsOver8'] for row in got['missingToComplete']),flush=True)
    write_report(out/'observations.json',data)
    here=Path(__file__).resolve().parent
    modules=['exposure.mjs','exposure-input.mjs','exposure-render.mjs','exposure-grid.mjs','exposure-transmission.mjs',
             'exposure-verification.mjs','exposure-contour-dom.mjs','export-frame.mjs','crossing-order.mjs','crossing-viewport.mjs']
    write_report(out/'runtime.json',{s:hashlib.sha256((here/s).read_text(encoding='utf8').encode()).hexdigest() for s in modules})
