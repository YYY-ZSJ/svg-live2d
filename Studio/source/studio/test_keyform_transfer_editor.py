"""Author the opposite eyebrow from a real mouse portrait and compare a native animator."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack,screenshot
from verify_head import picture,diff,raw_svg

def check(out):
    original=HERE/'examples/mouse-head-source/character.svg'
    m=json.loads((HERE/'examples/mouse-head.svgrig.json').read_text('utf8'))
    roots=['native-path-1157','native-path-1158'];m['rig']['parameters']['raise']={'min':0,'max':1};m['pose']['raise']=0
    m['rig']['forms']=[{'id':name,'target':target,'axes':[{'parameter':'raise','keys':[0,1]}],'pivot':[x,346],
             'keys':[] if i else [{'at':[1],'value':{'move':[2,-10],'angle':9,'scale':[1.04,.96]}}]}
             for i,(name,target,x) in enumerate(zip(['leftBrow','rightBrow'],roots,[263,385]))]
    m['animation']={'duration':2,'loop':True,'tracks':{'raise':[[0,0,'linear'],[1,1,'linear'],[2,0]]}}
    m['workspace']={'mode':'pose','playing':False};view=m['view'];size=tuple(view[2:])
    with TemporaryDirectory() as tmp,sync_playwright() as pw,browser_for(pw) as browser:
        tmp=Path(tmp);source=tmp/'model.json';source.write_text(json.dumps(m),encoding='utf8')
        editor=tmp/'editor.html';pack(source,editor,'editor')
        ui=open_page(browser,editor,(1180,760),capture=False)
        panel=ui.locator('details').filter(has=ui.get_by_text('复制、镜像与局部修形',exact=True))
        panel.locator('summary').click();panel.locator('[data-source]').select_option('leftBrow')
        panel.locator('[data-id]').select_option('rightBrow');panel.locator('[data-at] select').select_option('1')
        panel.locator('[data-mode]').select_option('x');panel.locator('[data-origin]').fill('324')
        ui.evaluate('studio.seek(1)');base=ui.locator('#drawing').screenshot()
        panel.locator('[data-preview]').click();draft=ui.locator('#drawing').screenshot()
        assert draft!=base and ui.evaluate("studio.snapshot().rig.forms[1].keys.length")==0
        panel.locator('[data-restore]').click();panel.locator('[data-apply]').click()
        assert ui.locator('#drawing').screenshot()==draft
        ui.locator('#undo').click();assert ui.locator('#drawing').screenshot()==base
        ui.locator('#redo').click();assert ui.locator('#drawing').screenshot()==draft
        with ui.expect_download() as d:ui.locator('#save').click()
        saved=tmp/'brows.json';d.value.save_as(saved);ui.close()
        player=tmp/'player.html';pack(saved,player);page=open_page(browser,player,size)
        native=browser.new_page(viewport={'width':size[0],'height':size[1]});raw_svg(native,original,view)
        crop=(185,274,408,346);frames=[];maxrgb=0;over=0
        for i in range(25):
            t=i/12;u=min(t,2-t);page.evaluate('t=>studio.seek(t)',t)
            native.evaluate("""u=>document.querySelectorAll('#eyebrows path').forEach((p,i)=>{
                const s=i?-1:1,x=i?385:263,y=346;
                p.setAttribute('transform','translate('+s*2*u+' '+(-10*u)+') rotate('+s*9*u+' '+x+' '+y+') translate('+x+' '+y+') scale('+(1+.04*u)+' '+(1-.04*u)+') translate('+(-x)+' '+(-y)+')');
            })""",u)
            reference=picture(screenshot(native));rendered=picture(screenshot(page))
            delta=diff(reference.crop(crop),rendered.crop(crop));maxrgb=max(maxrgb,delta['max_rgb']);over=max(over,delta['pixels_gt2'])
            if i in (0,6,12):frames.append(rendered.crop(crop))
        assert over<25,(maxrgb,over)
        out.mkdir(exist_ok=True,parents=True);w,h=frames[0].size;sheet=Image.new('RGB',(w*3,h))
        for i,f in enumerate(frames):sheet.paste(f,(w*i,0))
        sheet.save(out/'brow-transfer.png')
        report={'source':m['source']['sha256'],'objects':roots,'sourcePivot':[263,346],'mirrorX':324,'intermediateAndExtremeFrames':25,
                'browROI':crop,'independentNativeMaxChannel':maxrgb,'maxPixelsGt2':over,'previewUndoRedoReopen':True}
        (out/'brow-transfer.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n');print(report)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);args=p.parse_args();check(args.output)
