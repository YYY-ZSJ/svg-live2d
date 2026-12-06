"""Run the preregistered kimono workflow against the pinned Studio executable source."""
import argparse
import hashlib
import json
import math
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from authoring_chain_cases import configure_part
from import_svg import import_project
from observe import HERE, browser_for, open_page
from test_creation_chain import TIMES, capture, native_frame, observe_points, write
from test_export_media import difference
from registered_workflow_delivery import delivery, publish


CASE = HERE/'examples/holdout/kimono-workflow'
SOURCE = CASE/'original.svg'


def runtime(work, revision):
    archive = work/'source.zip'
    subprocess.run(['git','archive','-o',str(archive),revision,'--','docs', ':(glob)studio/**/*.mjs',
                    ':(glob)studio/**/*.py',':(glob)studio/**/*.md','studio/shell.html','studio/studio.css',
                    'studio/structure-native-probe.js','studio/vision/requirements.txt'],cwd=HERE.parent,check=True)
    with zipfile.ZipFile(archive) as z:
        z.extractall(work/'baseline')
    return work/'baseline'/'studio'


def command(cli, *args):
    return subprocess.run(['node',str(cli),*map(str,args)],check=True,capture_output=True,text=True,encoding='utf8')


def plan(c, reg, shared_region=False):
    # The two visible drawing runs straddle the flower in the author's paint stack.
    highlights = c['target']+'-lights'
    data = {'root':c['root'],'tip':c['tip'],'region':c['contact']}
    template = {**c,'title':'Girl in Kimono · 花簪串珠','spring':c['springKind'],'note':c['interpretation']}
    setup = configure_part(template,data,c['root'],c['tip'],None,reg['author']+' · '+reg['license'])
    result = []
    for item in setup['commands']:
        if item['op']=='structure.part':
            item['targets']=[c['target'],highlights]
        if shared_region and item['op']=='binding.set' and item['kind']=='surface' and item['value']['id']=='material':
            item['value']['targets']=[c['target'],highlights]
        result.append(item)
        if item['op']=='form.set':
            result.append({'op':'form.set','value':{**item['value'],'id':'light-shape','target':highlights}})
        elif item['op']=='physics-set':
            result.append({**item,'id':'light-response','target':highlights})
        elif not shared_region and item['op']=='binding.set' and item['kind']=='surface' and item['value']['id']=='material':
            result.append({'op':'binding.set','kind':'surface','value':{**item['value'],'id':'light-material','targets':[highlights]}})
        elif item['op']=='binding.set' and item['kind']=='occlusion':
            result.append({'op':'binding.set','kind':'occlusion','value':{**item['value'],'id':'light-contact',
                           'subject':highlights,'regionSurface':'material' if shared_region else 'light-material'}})
    return {'op':'batch','commands':result}


def stage_edit(page,c):
    page.evaluate('([id,i])=>studio.select(id,i)',[c['editPath'],c['editPoint']])
    page.evaluate('studio.seek(.375)')
    page.locator('#editMode').click()
    points=page.evaluate("""async ([id,i,[dx,dy]])=>{
      const {pointsOf}=await import('studio/path-data.mjs'),p=pointsOf(studio.inspect(id).attrs.d)[i];
      const m=document.querySelector('#drawing svg').getElementById(id).getScreenCTM();
      return [[p.x,p.y],[p.x+dx,p.y+dy]].map(([x,y])=>{const q=new DOMPoint(x,y).matrixTransform(m);return [q.x,q.y]});
    }""",[c['editPath'],c['editPoint'],c['editDeltaLocal']])
    revision=page.evaluate('studio.snapshot().revision')
    page.mouse.move(*points[0]);page.mouse.down();page.mouse.move(*points[1],steps=6);page.mouse.up()
    page.wait_for_function('r=>studio.snapshot().revision===r+1',arg=revision)
    return page.evaluate("""async ([id,i])=>{const {pointsOf}=await import('studio/path-data.mjs'),
      p=pointsOf(studio.inspect(id).attrs.d)[i];return {op:'point',id,segment:p.segment,role:p.role,x:p.x,y:p.y};
    }""",[c['editPath'],c['editPoint']])


def run(work,out,registration,report,shared_region):
    c=registration['design'];view=registration['view'];src=runtime(work,registration['baseline']);cli=src/'cli.mjs'
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()==registration['sourceSha256']
    blank=work/'blank.json';command(cli,'new',blank);html=work/'editor.html';command(cli,'pack',blank,html,'editor')
    commands=[];log=report['operations'];checks=report['checks']
    def record(page,cmd):
        start=time.monotonic();old=page.evaluate('studio.snapshot().revision')
        try:
            result=page.evaluate('c=>studio.dispatch(c)',cmd)
        except Exception as exc:
            reason=str(exc).splitlines()[0]
            log.append({'op':cmd['op'],'before':old,'after':page.evaluate('studio.snapshot().revision'),
                        'ok':False,'reason':reason,'automationSeconds':time.monotonic()-start})
            return False
        log.append({'op':cmd['op'],'before':old,'after':result,'ok':True,'automationSeconds':time.monotonic()-start})
        commands.append(cmd)
        return True
    with sync_playwright() as api,browser_for(api) as browser:
        report['chrome']=browser.version
        page=open_page(browser,html,(1480,900),False);page.set_default_timeout(20000)
        page.locator('#file').set_input_files(SOURCE)
        page.wait_for_function('sha=>studio.snapshot().source.sha256===sha',arg=registration['sourceSha256'])
        checks['browserPythonSourceEqual']=page.evaluate('studio.snapshot().source.svg')==import_project(SOURCE)['source']['svg']
        native=native_frame(browser,SOURCE,view);_,bare=capture(page,work/'bare.zip',view,[0])
        checks['rawVsNative']=difference(native,bare[0])
        assert record(page,{'op':'structure.analyze'}),log[-1]
        report['automatic']=page.evaluate("""ids=>{const a=studio.snapshot().structure.parts;return ids.map(id=>{
          const p=a.find(p=>p.targets?.includes(id));return {id,kind:p?.kind??null,axis:p?.axis??null,origin:p?.origin??null,status:p?.status??null};
        })}""",c['members'])
        group={'op':'group','id':c['target'],'members':c['members']}
        combined=record(page,group)
        if combined:
            raise RuntimeError('Pinned baseline unexpectedly combined non-adjacent paint runs; inspect native order before rigging.')
        assert record(page,{**group,'members':c['members'][:13]}),log[-1]
        assert record(page,{**group,'id':c['target']+'-lights','members':c['members'][13:]}),log[-1]
        assert record(page,plan(c,registration,shared_region)),log[-1]
        pre,preimages=capture(page,work/'bound.zip',view,[0,.375])
        checks['boundVsNative']=difference(bare[0],preimages[0])
        observations=observe_points(page,c,[c['root'],c['tip']])
        checks['motion']={'peakRootDrift':max(math.dist(c['root'],r['positions'][0]) for r in observations),
                          'peakTipTravel':max(math.dist(c['tip'],r['positions'][1]) for r in observations),
                          'swayRange':[min(r['pose']['sway'] for r in observations),max(r['pose']['sway'] for r in observations)],
                          'maxPhysicsOffset':max(abs(r['physics']['offset']) for r in observations)}
        original=page.evaluate('studio.source()');before=page.evaluate('studio.snapshot().revision')
        start=time.monotonic();edit=stage_edit(page,c);commands.append(edit)
        log.append({'op':'point','input':'stage-pointer','before':before,'after':before+1,'ok':True,'automationSeconds':time.monotonic()-start})
        changed=page.evaluate('studio.source()')
        _,peak=capture(page,work/'changed.zip',view,[.375])
        checks['editPixels']=difference(preimages[1],peak[0])
        for op,desired,pixels_before in [('undo',original,preimages[1]),('redo',changed,peak[0])]:
            page.locator('#'+op).click();commands.append({'op':op})
            _,restored=capture(page,work/(op+'.zip'),view,[.375])
            checks[op]={'sourceEqual':page.evaluate('studio.source()')==desired,'pixels':difference(pixels_before,restored[0])}
        part='review/'+c['part']
        report['confirmationAfterEdit']=page.evaluate('id=>studio.reviewStructure(id).candidates[0].sourceState',part)
        assert record(page,{'op':'structure.confirm','id':part,'value':{},'note':'改稿后复核相同 19 条串珠色面、外圈及高光。'}),log[-1]
        page.evaluate('studio.seek(.375)')
        saved=out/'character.svgrig.json'
        with page.expect_download() as download:page.locator('#save').click()
        download.value.save_as(saved)
        write(out/'commands.json',commands)
        rows,images=capture(page,work/'authored.zip',view,TIMES)
        for i in (0,6,18):
            Image.fromarray(images[i].astype('uint8')).save(out/f'frame-{i:02}.png')
        montage=Image.new('RGB',(621,273),'white')
        for j,i in enumerate((0,6,18)):
            crop=Image.fromarray(images[i].astype('uint8')).crop((185,83,254,174)).resize((207,273),Image.Resampling.NEAREST)
            montage.paste(crop,(207*j,0),crop.getchannel('A'))
        montage.save(out/'tassel-poses.png')
        page.close()
        delivery(src,work,out,browser,registration,rows,images,report)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path);parser.add_argument('--repack',action='store_true')
    parser.add_argument('--shared-region-baseline',action='store_true',help='重放首次建模时被校验拒绝的跨片段遮挡表面')
    args=parser.parse_args();out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    reg=json.loads((CASE/'registration.json').read_text(encoding='utf8'))
    if args.repack:
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);_,info=publish(runtime(work,reg['baseline']),work,out,reg)
            original=json.loads((out/'checks.json').read_text(encoding='utf8'))['package']
            if any(info[k]!=original[k] for k in ['filesChecked','projectHash','entry']):
                raise ValueError('重包工程或文件数量与原验证不符')
            write(out/'package.json',info)
        return
    if (out/'checks.json').exists():
        parser.error('该目录已保留一次验证结果，请另选复测目录。使用 --repack 可单独重建已验证的便携包。')
    report={'baseline':reg['baseline'],'registrationSha256':hashlib.sha256((CASE/'registration.json').read_bytes()).hexdigest(),
            'operations':[],'checks':{},'humanMinutes':None,'modelApiCalls':0,'automationWallSeconds':None}
    started=time.monotonic()
    try:
        with tempfile.TemporaryDirectory() as temp:run(Path(temp),out,reg,report,args.shared_region_baseline)
    except Exception as exc:
        report['runnerError']=str(exc).splitlines()[0]
        raise
    finally:
        report['automationWallSeconds']=time.monotonic()-started
        write(out/'checks.json',report)


if __name__=='__main__':main()
