"""Exercise authoring, the actual Web Audio graph, source fidelity and deterministic mixed playback."""
import argparse
import base64
import io
import json
import tempfile
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack
from performance_mouse import source
from test_motion_events_browser import cli

VIEW = [166, 250, 370, 312]


def picture(page, **options):
    data=page.evaluate("""async opt=>{const blob=await studio.exportMedia(opt);return await new Promise(resolve=>{
      const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob);});}""",
        {'format':'png','width':370,'height':312,'view':VIEW,**options})
    return Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA')


def exercise(browser,tmp,out):
    path=tmp/'rest.json';source(path);html=tmp/'edit.html';pack(path,html,'editor')
    base=tmp/'base.html';pack(HERE/'examples/mouse-head.svgrig.json',base);original=open_page(browser,base,(650,700),False)
    rest=picture(original,pose=original.evaluate('studio.snapshot().pose'));original.close()
    page=open_page(browser,html,(1160,820),False);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    assert picture(page,pose=page.evaluate('studio.snapshot().pose')).tobytes()==rest.tobytes()
    page.get_by_text('表情与录音口型',exact=True).click();el=lambda k:page.locator(f'[data-perf="{k}"]')
    for k,v in [('id','smile'),('label','抬眉微笑')]:el(k).fill(v)
    for id_,value in [('mouthWide','.8'),('brow','.7')]:
        check=el('values').locator(f'input[data-parameter="{id_}"]');check.check();check.locator('..').locator('input[type=number]').fill(value)
    el('save').click();page.wait_for_function("studio.snapshot().animation.clips?.some(c=>c.id==='smile')")
    for k,v in [('start','.1'),('end','3.5'),('weight','.7'),('fadeIn','.25'),('fadeOut','.25')]:el(k).fill(v)
    el('mix').click();page.wait_for_function("studio.snapshot().animation.layers?.some(l=>l.id==='smile-mix')")
    for k,v in [('voiceId','dialogue'),('offset','.25')]:el(k).fill(v)
    el('parameter').select_option('mouthOpen');el('file').set_input_files(HERE/'examples/performance-evidence/line.wav')
    page.get_by_text('音量包络设置',exact=True).click()
    for k,v in [('reference','.12'),('floor','.012'),('attack','.012'),('release','.045')]:el(k).fill(v)
    rev=page.evaluate('studio.snapshot().revision');el('generate').click()
    page.wait_for_function('r=>studio.snapshot().revision===r+1',arg=rev)
    lookup="studio.snapshot().animation.clips.find(c=>c.id==='dialogue')"
    clip=page.evaluate(lookup);values=clip['tracks']['mouthOpen'];peak=max(values,key=lambda k:k[1]);assert peak[1]>.9,peak
    assert cli('info',path)['revision']==rev-2
    manual=.27;page.evaluate("([t,v])=>studio.dispatch({op:'motion-key',clip:'dialogue',name:'mouthOpen',time:t,value:v})",[peak[0],manual])
    assert page.evaluate('t=>studio.seek(t).pose.mouthOpen',.25+peak[0])==manual
    for _ in range(2):page.locator('#undo').click()
    assert not page.evaluate(lookup) and not page.evaluate("studio.snapshot().resources?.['audio/line.wav']")
    for _ in range(2):page.locator('#redo').click()
    assert page.evaluate('t=>studio.seek(t).pose.mouthOpen',.25+peak[0])==manual
    # A second take tests reverse, fades and actual overlapping outputs without changing the editable source lip curve.
    reverse={'op':'motion-layer','id':'echo','clip':'dialogue','start':.3,'end':2.8,'rate':-1,'offset':clip['duration'],'weight':.3,'fadeIn':.1,'fadeOut':.2}
    page.evaluate('c=>studio.dispatch(c)',reverse)
    with page.expect_download() as d:page.locator('#save').click()
    saved=tmp/'overlap.json';d.value.save_as(saved)
    packed=tmp/'player.html';pack(saved,packed);p=open_page(browser,packed,(790,600),False)
    p.evaluate("""()=>{const connect=AudioNode.prototype.connect;window.meters=[];
      AudioNode.prototype.connect=function(target,...rest){if(this instanceof GainNode&&target===this.context.destination){
         const meter=this.context.createAnalyser();meter.fftSize=256;connect.call(this,meter);meters.push(meter);}
         return connect.call(this,target,...rest);};
      window.energy=()=>Math.max(0,...meters.map(m=>{const a=new Float32Array(m.fftSize);m.getFloatTimeDomainData(a);return a.reduce((s,x)=>s+x*x,0)/a.length;}));
    }""")
    p.evaluate('studio.seek(.38);studio.play()')
    p.wait_for_function("studio.audioState().voices.length===2&&energy()>.00001")
    audio=p.evaluate('({state:studio.audioState(),energy:energy()})');p.evaluate('studio.pause()')
    assert not p.evaluate('studio.audioState().voices') and not p.evaluate('studio.audioState().enabled')
    for voice in audio['state']['voices']:assert abs(voice['clipTime']-voice['audioTime'])<.15,voice
    assert sorted(v['rate'] for v in audio['state']['voices'])==[-1,1]
    poses=[]
    for t in [0,.25+peak[0],1.0,2.0,2.75,5.0,1.0]:
        sample=p.evaluate('t=>studio.seek(t)',t);editor=page.evaluate('t=>studio.seek(t)',t);assert editor==sample
        assert cli('sample',saved,t)==sample['pose']; poses.append({'time':t,'pose':sample['pose'],'spring':sample['physics'][0]})
        if t==0:
            displays=p.evaluate("['mouth_closed','oral_cavity'].map(id=>getComputedStyle(document.querySelector('#drawing svg').getElementById(id)).display)")
            assert displays[0]!='none' and displays[1]=='none',displays
    assert poses[2]==poses[-1] and poses[2]['pose']['blink']==1 and poses[2]['pose']['pitch']==10 and poses[3]['pose']['yaw']==-16
    assert abs(poses[2]['spring']['velocity'])>1 and poses[2]['pose']['brow']>.45
    # Keep the published dialogue intelligible. The same saved echo layer can be enabled for the reverse/mix stress check.
    page.evaluate("studio.dispatch({op:'motion-layer',id:'echo',enabled:false})")
    with page.expect_download() as d:page.locator('#save').click()
    d.value.save_as(out/'mouse-speech.svgrig.json')
    actual=max((v for v in values if v[0]!=peak[0]),key=lambda v:v[1])
    sheet=Image.new('RGB',(370*4,312),'white')
    for i,t in enumerate([0,.25+actual[0],1.,2.]):
        im=picture(page,time=t);sheet.paste(im,(370*i,0),im)
    sheet.save(out/'poses.png');assert not errors,errors
    p.close();page.close()
    return {'defaultRgbaDifferencePixels':0,'frames':len(values),'revisionBeforeVoice':rev,'sourcePeakTime':peak[0],
        'sourcePeakValue':peak[1],'editedPeak':manual,'samples':poses,'webAudio':audio,'restored':True,
        'sheetTimes':[0,.25+actual[0],1.,2.],'publishedReverseLayer':'present, muted'}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);out=parser.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as b:result=exercise(b,Path(tmp),out)
    (out/'authoring.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({'frames':result['frames'],'speech':True,'reopen':True}))
