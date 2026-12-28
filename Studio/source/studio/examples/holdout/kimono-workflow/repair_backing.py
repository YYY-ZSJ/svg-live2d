"""Post-hoc allocation of the shared black SVG silhouette. Keeps the registered first pass intact."""
import argparse
import json
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright

CASE=Path(__file__).resolve().parent
sys.path.insert(0,str(CASE.parents[2]))
from observe import browser_for, open_page
from registered_workflow_delivery import delivery
from test_creation_chain import TIMES, capture, write
from test_export_media import difference
from verify_registered_workflow import command, runtime


DONOR='native-path-25'
BACK='tassel-backing'
ROI=(185,82,252,174)


def create(tag,id,parent,attrs=None):
    return {'op':'create','tag':tag,'id':id,'parent':parent,'attrs':attrs or {}}


def corrected_shapes(page):
    # Only the exposed, shared outline is known. The hidden hair edge follows the original
    # adjacent cubic, with end offsets chosen to meet both ends of the retained contour.
    return page.evaluate("""async()=>{
      const {pathSegments,serializeSegments}=await import('studio/path-data.mjs');
      const donor=pathSegments(studio.inspect('native-path-25').attrs.d,{sourceCommands:true});
      const s=pathSegments(studio.inspect('native-path-92').attrs.d)[1],p=[s.from,s.c1,s.c2,s.end];
      function at(t){return [0,1].map(i=>(1-t)**3*p[0][i]+3*t*(1-t)**2*p[1][i]+3*t*t*(1-t)*p[2][i]+t**3*p[3][i]);}
      function tAtY(y){let lo=0,hi=1;for(let i=0;i<45;i++){let t=(lo+hi)/2;if(at(t)[1]>y)lo=t;else hi=t;}return (lo+hi)/2;}
      function derivative(t){return [0,1].map(i=>3*((1-t)**2*(p[1][i]-p[0][i])+2*t*(1-t)*(p[2][i]-p[1][i])+t*t*(p[3][i]-p[2][i])));}
      const start=[donor[101].end[0]+.65,donor[101].end[1]],end=[donor[119].end[0]-1.8,donor[119].end[1]];
      const a=tAtY(start[1]),b=tAtY(end[1]);
      const widthA=start[0]-at(a)[0],widthB=end[0]-at(b)[0];
      function control(p,t,sign){return p.map((v,i)=>v+sign*(derivative(t)[i]*(b-a)+(i===0?widthB-widthA:0))/3);}
      const bridge={type:'C',command:'C',from:start,c1:control(start,a,1),c2:control(end,b,-1),end};
      const retainedFill='M-2 -2H262V684H-2Z';
      const allocation='M'+start.join(' ')+serializeSegments([bridge])+'L260 '+end[1]+'L260 168L229 168 Q225.2 165.5 '+start.join(' ')+'Z';
      const footprints=[];
      for(const n of [985,987,989,991,993,995,996]){
        const original=pathSegments(studio.inspect('native-path-'+n).attrs.d,{sourceCommands:true});
        const from=original.findLastIndex(s=>s.type==='M');
        footprints.push({source:'native-path-'+n,d:original.slice(from).map(s=>s.raw).join(' ')+' Z'});
      }
      return {stationary:retainedFill+' '+allocation,footprints,color:studio.inspect('native-path-25').attrs.fill};
    }""")


def partition(model,geometry,c,page=None):
    parent='native-g-1';defs='backing-sources';clip='stationary-backing-clip';mask='bead-rim-matte'
    steps=[
        create('defs',defs,parent),
        {'op':'reparent','id':DONOR,'parent':defs,'keepLocal':True},
        create('clipPath',clip,defs,{'clipPathUnits':'userSpaceOnUse'}),
        create('path','retained-hair-side',clip,{'d':geometry['stationary'],'clip-rule':'evenodd'}),
        create('mask',mask,defs,{'maskUnits':'userSpaceOnUse','maskContentUnits':'userSpaceOnUse','mask-type':'alpha',
               'x':'194','y':'80','width':'61','height':'94'}),
        create('g','bead-backing-interiors',mask,{'fill':'white','stroke':'white','stroke-width':'7','stroke-linejoin':'round'}),
        create('use','static-backing',parent,{'href':'#'+DONOR,'clip-path':'url(#'+clip+')'}),
        create('g',BACK,parent),
        create('use','moving-backing',BACK,{'href':'#'+DONOR,'mask':'url(#'+mask+')'}),
    ]
    for item in geometry['footprints']:
        steps.append(create('path','rim-'+item['source'],'bead-backing-interiors',{'d':item['d']}))
    steps.extend(backing_bindings(model,c,'原 SVG 全身底色外缘与珠子共用。发侧隐藏边界参照原发缘三次曲线接续。活动边沿以原串珠外环及末珠饰纹限域，并由原全身底色轮廓裁剪。'))
    return {'op':'batch','commands':steps}


def backing_bindings(model,c,note):
    rig=model['rig']
    skin=next(s for s in rig['skins'] if s['target']==c['target'])
    form=next(f for f in rig['forms'] if f['target']==c['target'])
    spring=next(f for f in rig['physics'] if f['target']==c['target'])
    return [{'op':'skin.set','value':{**skin,'id':'backing-skin','target':BACK}},
                  {'op':'form.set','value':{**form,'id':'backing-shape','target':BACK}},
                  {'op':'physics-set',**spring,'id':'backing-spring','target':BACK},
                  {'op':'structure.part','id':'tassel-backing','kind':'accessory','owner':'review/tassel','targets':[BACK],
                   'axis':{'root':c['root'],'tip':c['tip']},'note':note},
                  {'op':'structure.confirm','id':'review/tassel','value':{},'note':'维持预登记串珠成员和固定点，分出共用底色后复核同一逻辑部件。'}]


def erode(test):
    return np.asarray(Image.fromarray(test.astype('uint8')*255).filter(ImageFilter.MinFilter(5)))>0


def measure(rest,residual,matrix,frame):
    # At these interior pixels every other stationary painted source is transparent. Source
    # occupancy and the independently measured group transform constrain the moving outline.
    x,y,r,b=ROI;yy,xx=np.mgrid[y:b,x:r]
    m=np.array([[matrix[0],matrix[2],matrix[4]],[matrix[1],matrix[3],matrix[5]],[0,0,1]])
    src=np.linalg.inv(m)@np.stack([xx+.5,yy+.5,np.ones_like(xx)]).reshape(3,-1)
    u,v=np.floor(src[:2]).astype(int).reshape(2,*xx.shape)
    h,w=rest.shape[:2];in_view=(u>=0)&(u<w)&(v>=0)&(v<h)
    u=np.clip(u,0,w-1);v=np.clip(v,0,h-1)
    clear=erode(residual[:,:,3]<=8)
    empty=erode(rest[:,:,3]<=8);opaque=erode(rest[:,:,3]>=247)
    known=clear[yy,xx]&in_view;coverage=frame[yy,xx,3]
    back=known&opaque[yy,xx]&empty[v,u]
    front=known&clear[v,u]&opaque[v,u]
    return {'knownVacated':int(back.sum()),'opaqueAtVacated':int((back&(coverage>=128)).sum()),
            'knownMovingInterior':int(front.sum()),'holesInMovingInterior':int((front&(coverage<128)).sum())}


def run(out,with_delivery,build_edit=partition):
    reg=json.loads((CASE/'registration.json').read_text(encoding='utf8'));c=reg['design'];view=reg['view']
    if out in [CASE,CASE/'assisted',CASE/'first-pass']:
        raise ValueError('Choose a separate directory for the post-hoc correction')
    started=time.monotonic()
    initial=CASE/'assisted/character.svgrig.json';out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(temp);cli=runtime(work,reg['baseline'])/'cli.mjs';html=work/'inspect.html';command(cli,'pack',initial,html,'editor')
        ui=open_page(browser,html,(1480,900),False);model=ui.evaluate('studio.snapshot()')
        removed=[{'op':'style','id':t,'name':'opacity','value':'0'} for t in [c['target'],c['target']+'-lights',DONOR]]
        _,stationary=capture(ui,work/'stationary.zip',view,[0],removed)
        matrices=ui.evaluate("""times=>times.map(t=>{studio.seek(t);const s=document.querySelector('#drawing svg'),
          m=s.getScreenCTM().inverse().multiply(s.getElementById('hanging-beads').getScreenCTM());return [m.a,m.b,m.c,m.d,m.e,m.f]})""",TIMES)
        _,before=capture(ui,work/'before.zip',view,TIMES)
        geometry=corrected_shapes(ui)
        edit=build_edit(model,geometry,c,ui)
        write(out/'correction.json',edit)
        ui.evaluate('cmd=>studio.dispatch(cmd)',edit)
        rows,after=capture(ui,work/'after.zip',view,TIMES)
        ui.evaluate('studio.seek(.375)')
        saved=out/'character.svgrig.json'
        with ui.expect_download() as dl:ui.locator('#save').click()
        dl.value.save_as(saved)
        pairs=[]
        for i,t in enumerate(TIMES):
            d=difference(before[i],after[i])
            prior=measure(before[0],stationary[0],matrices[i],before[i]);now=measure(before[0],stationary[0],matrices[i],after[i])
            reference=before[i].copy();x,y,r,b=ROI;reference[y:b,x:r]=after[i][y:b,x:r]
            pairs.append({'t':t,'prior':prior,'after':now,'change':d,'outside':difference(reference,after[i])})
        for i in [0,6,18,19]:
            Image.fromarray(after[i].astype('uint8')).save(out/f'frame-{i:02}.png')
        out_image=Image.new('RGB',(621,546),'white')
        for row,arr in enumerate([before,after]):
            for col,i in enumerate([0,6,18]):
                img=Image.fromarray(arr[i].astype('uint8')).crop((185,83,254,174)).resize((207,273),Image.Resampling.NEAREST)
                out_image.paste(img,(207*col,273*row),img.getchannel('A'))
        out_image.save(out/'comparison.png')
        state=ui.evaluate('studio.source()');ui.locator('#undo').click()
        _,undo=capture(ui,work/'undo.zip',view,[.5]);ui.locator('#redo').click()
        _,redo=capture(ui,work/'redo.zip',view,[.5]);restored=ui.evaluate('studio.source()')==state
        ui.close();reopened=work/'saved.html';command(cli,'pack',saved,reopened,'player')
        p=open_page(browser,reopened,(1000,800),False);_,seen=capture(p,work/'saved.zip',view,TIMES);p.close()
        checks={'frames':pairs,'undoPeak':difference(before[6],undo[0]),'redoPeak':difference(after[6],redo[0]),
                'redoSource':restored,'savedPlayerMax':max(difference(a,b)['max'] for a,b in zip(after,seen,strict=True))}
        checks['gates']={
            'neutralMatchesSameEditedSourceAtRegisteredTolerance':pairs[0]['change']['max']<=2,
            'observedVacatedInteriorsClear':all(f['after']['opaqueAtVacated']==0 for f in pairs),
            'observedMovingInteriorsCovered':all(f['after']['holesInMovingInterior']==0 for f in pairs),
            'historyAndPlayer':restored and all(checks[k]['max']==0 for k in ('undoPeak','redoPeak')) and checks['savedPlayerMax']==0}
        if with_delivery:
            report={'checks':{}}
            delivery(cli.parent,work,out,browser,reg,rows,after,report)
            checks['delivery']=report
            pc=report['checks'];media=pc['media']
            checks['gates']['delivery']=not report['package']['externalRequests'] and all(
                entry['replayRowsEqual'] and entry['outputMax']==0 and all(entry['randomAccess'])
                and all(d['max']==0 for d in entry['defaultVsStage']) for entry in pc['portable'].values()
            ) and all(d['max']==0 for d in pc['localDefaultVsStage']) and media['sequenceFrames']==25 and (
                media['sequenceMax']==media['standaloneSvg']['max']==0 and media['movie']['frames']==24
                and media['movie']['seconds']==2 and media['movie']['maxMeanRgbError']<3)
        checks['machineSeconds']=round(time.monotonic()-started,2)
        write(out/'checks.json',checks)
        return checks['gates']


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    parser.add_argument('--skip-delivery',action='store_true',help='Only inspect the frame changes and saved player')
    parser.add_argument('--require-all',action='store_true',help='Exit nonzero for any unmet measured gate')
    args=parser.parse_args()
    results=run(args.output.resolve(),not args.skip_delivery)
    print(json.dumps(results))
    if args.require_all and not all(results.values()):
        raise SystemExit(1)
