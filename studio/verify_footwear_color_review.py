"""Select a visible source skin witness in Studio and replay a reviewed foot without moving its shin."""
import argparse
import os
from pathlib import Path
import tempfile
import zipfile

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from test_export_media import difference,pixels,run_export,screenshot_surface,truth_page
from verify_ankle_binding import native_rotation
from verify_footwear_contact import crop,on_white
from verify_footwear_landmarks import ROOT
from verify_head import sheet
from verify_skin_regions import raw_page,read
from verify_structure import command,write
from vision_anime_editor_check import live_server
from vision_footwear import Models,capture_registered,review


def hand_review(project,case,work,out,browser):
    with live_server(project,os.environ.copy()) as url:
        p=browser.new_page(viewport={'width':1250,'height':900},accept_downloads=True);p.goto(url);p.wait_for_function('!!window.studio')
        panel=p.locator('details').filter(has=p.locator('[data-anime]'));panel.locator(':scope > summary').click()
        panel.locator('[data-part]').select_option(case['query'])
        p.get_by_text('核对原画中相同画色的表面',exact=True).click()
        hand=case['selectedKnownHand'];panel.locator('[data-color-source]').select_option(hand)
        panel.locator('svg[aria-label="原画上可见的同色参照点"]').screenshot(path=str(out/'source-witness.png'))
        panel.locator('[data-color-note]').fill('在静止原画看到该绘片包含裸露上臂和手掌。')
        panel.locator('[data-color-skin]').click()
        confirmed='id=>studio.snapshot().structure.parts.find(p=>p.id===id).status==="confirmed"'
        p.wait_for_function(confirmed,arg=hand);p.locator('#undo').click()
        p.wait_for_function('id=>!('+confirmed+')(id)',arg=hand);p.locator('#redo').click();p.wait_for_function(confirmed,arg=hand)
        panel.locator('[data-footwear]').click()
        p.wait_for_function('id=>studio.snapshot().structure.parts.find(p=>p.id===id).footwearReview.reason==="matches-confirmed-skin"',
                            arg=case['query'],timeout=120000)
        result={p['id']:p for p in p.evaluate('studio.snapshot().structure.parts') if p['id'] in case['manualFootParts']}
        assert all(v['footwearReview']['decision']=='unknown' and v['footwearReview']['skinPaintEvidence']['id']==hand
                   and not any(a['basis'].endswith('foot-ankle') for a in v.get('anchorCandidates',[])) for v in result.values())
        saved=work/'after-hand.json'
        with p.expect_download() as dl:p.locator('#save').evaluate('b=>b.click()')
        dl.value.save_as(saved);p.close()
        entry=work/'saved-editor.html';pack(saved,entry,'editor');p=open_page(browser,entry,(640,640))
        assert p.evaluate('studio.snapshot().structure')==read(saved)['structure'];p.close()
        return saved


def replay(file,case,spec,work,out,b):
    m=read(file);w,h=spec['size'];origin=np.asarray(m['view'][:2]);scale=np.asarray(m['view'][2:])/[w,h]
    xy=lambda pt:(origin+np.array(pt)*scale).tolist()
    target=spec['target'];pivot=xy(spec['pivotPx']);param='foot-angle';bone='reviewed-foot'
    ops=[{'op':'structure.confirm','id':id_,'value':{'kind':'skin'},'note':'原画此片从小腿连续伸向裸露的足部。'} for id_ in case['manualFootParts']]
    ops.extend([{'op':'param.set','id':param,'value':{'min':-8,'max':8,'unit':'°'}},
        {'op':'skeleton.set','value':{'id':bone,'x':pivot[0],'y':pivot[1],'length':22,'angle':0,'drivers':{'angle':[{'parameter':param,'gain':1}]}}},
        {'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':param,'keys':[[t,v,'linear'] for t,v in spec['action']['angles']]}])
    command(file,ops);rigid=work/'whole.json';rigid.write_bytes(file.read_bytes())
    command(rigid,[{'op':'skin.set','value':{'id':'whole','target':target,'weights':{bone:1}}}])
    y=spec['seamY']+spec['depthPx'];l,r=spec['localBoxX']
    command(file,[{'op':'skeleton.set','value':{'id':'hold-shin','x':0,'y':0,'angle':0,'length':1}},
             {'op':'skin.bindRegions','id':'fixed-shin','target':target,'fixedBone':'hold-shin',
              'regions':[{'bone':bone,'box':xy([l,y])+xy([r,spec['boxBottom']]),'margin':spec['depthPx']*scale[1]}],
              'note':'在确认过的右足绘片内保留活动足部，接近静止裤脚的同一块小腿肤色逐渐固定。'}])
    assert read(file)['source']==m['source']
    art=raw_page(b,ROOT/'../barefoot-holdout/gdj/source.svg',m['view'],[w,h])
    # The source has no stable XML IDs. Rotate the delivered original and compare inside the isolated foot window.
    root=art.evaluate("""()=>{const s=document.querySelector('svg'),g=document.createElementNS(s.namespaceURI,'g');g.id='entire-original';
      [...s.children].filter(n=>!['defs','metadata','title','desc','style'].includes(n.localName)).forEach(n=>g.append(n));s.append(g);return g.id}""")
    native_rotation(art,[root],pivot);rest=pixels(art.screenshot(omit_background=True));all_rows={};still=[]
    for label,src in [('whole',rigid),('local',file)]:
        html=src.with_suffix('.html');pack(src,html);page=truth_page(b,html,[w,h]);rows=[]
        for i in range(25):
            t=i/12;keys=np.asarray(spec['action']['angles']);angle=float(np.interp(t,keys[:,0],keys[:,1]))
            art.evaluate('v=>rotateFoot(v)',angle);ideal=pixels(art.screenshot(omit_background=True));current=screenshot_surface(page,t)
            core=spec['footCore'];protected=sum(difference(crop(current,q),crop(rest,q))['over8'] for q in spec['protected'])
            rows.append({'t':t,'footCoreOver8':difference(crop(current,core),crop(ideal,core))['over8'],'protectedWindowOver8':protected})
            if i in (0,24):assert not difference(current,rest)['max']
            if i in (6,18):still.append((label+' '+str(angle),Image.fromarray(on_white(current)[541:633,140:293].astype('uint8'))))
        page.close();all_rows[label]=rows
    art.close();sheet(out/'motion.png',still,width=245)
    svg=work/'limit.svg';run_export(file,svg,'--width',str(w),'--height',str(h),'--time','.5')
    pg=b.new_page(viewport={'width':w,'height':h});pg.goto(svg.as_uri());single=pixels(pg.screenshot(omit_background=True));pg.close()
    truth=truth_page(b,file.with_suffix('.html'),[w,h]);independent=difference(single,screenshot_surface(truth,.5));truth.close()
    with zipfile.ZipFile(out/'editable.zip','w',zipfile.ZIP_DEFLATED) as z:
        z.write(file,'barefoot.svgrig.json');z.write(svg,'limit.svg');z.writestr('CREDITS.txt','Cartoon Child 2, GDJ, CC0. https://openclipart.org/detail/282747')
    return {'frames':all_rows,'independentSVG':independent,'extraManualFootConfirmations':2,'sourceRetained':True}


def run(out):
    base=ROOT/'color-review';cfg=read(base/'protocol.json');spec=read(base/'motion.json');models=Models(offline=True);out.mkdir(parents=True,exist_ok=True)
    for case,ref in zip(cfg['cases'],read(ROOT/'protocol.json')['cases']):
        name=case['name'];assert name==ref['name']
        with tempfile.TemporaryDirectory() as t:
            work=Path(t);file=work/'original.json'
            with zipfile.ZipFile(ROOT/'results'/name/'editable.zip') as z:file.write_bytes(z.read('two-reviewed-ankles.svgrig.json'))
            m=read(file);rgb,codes,table,_=capture_registered(file,m['view'],max(ref['raster']),ref['rgbSha256'])
            before={p['id']:p.get('footwearReview',{}) for p in m['structure']['parts']};s=review(m,rgb,codes,table,models)
            after={p['id']:p.get('footwearReview',{}) for p in s['parts']}
            assert all(r.get('decision')==after[k].get('decision') and r.get('sideHypothesis')==after[k].get('sideHypothesis') for k,r in before.items())
            choices=after[case['query']].get('paintReviewChoices',{}).get('candidates',[])
            for c in choices:
                x,y=np.rint((np.asarray(c['point'])-m['view'][:2])*np.asarray(ref['raster'])/m['view'][2:]).astype(int)
                assert table.get(int(codes[y,x]))==c['source']
            report={'offered':choices,'unchangedAutomaticDecisions':True,'humanSeconds':None}
            if 'selectedKnownHand' in case:
                command(file,[{'op':'structure.import','value':s}])
                with sync_playwright() as api,browser_for(api) as b:
                    saved=hand_review(file,case,work,out,b)
                    report.update(manualHand=case['selectedKnownHand'],undoRedoSaveReopen=True,afterOneHand='both unknown, no shoe axes',motion=replay(saved,case,spec,work,out,b))
            else:assert not choices
            write(out/(name+'.json'),report)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);run(p.parse_args().output)
