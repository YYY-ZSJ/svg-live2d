"""Check the offline AI authoring surface against a fresh standalone player."""
import json
import tempfile
import subprocess
from pathlib import Path
from observe import browser_for, open_page, pack, screenshot, sync_playwright

HERE = Path(__file__).resolve().parent
REQUEST = {"cues": [{"id": "look", "at": .5, "face": {"yaw": .5, "blink": 1}}],
           "expect": [{"at": .5, "values": {"yaw": 9, "blink": 1}}]}


def compare(folder, browser):
    source = HERE/'examples/crystal.svgrig.json'
    editor = folder/'editor.html'
    pack(source, editor, 'editor')
    page = open_page(browser, editor, [420, 420])
    page.context.set_offline(True)
    before = page.evaluate("studio.snapshot()")
    at = page.evaluate("studio.ai.find('yaw')")
    assert at['items'][0]['id'] == 'yaw'
    page.evaluate('studio.seek(.5)')
    original = screenshot(page)
    msg = page.evaluate("r=>studio.ai.preview(r)", REQUEST)
    assert msg['verified'] == 2 and msg['at'] == .5
    assert page.evaluate("studio.ai.info().revision") == before['revision']
    assert page.evaluate("studio.ai.sample({times:[.5],params:['yaw','blink']},true).rows") == [[.5, 9, 1]]
    assert page.evaluate("studio.snapshot().history") == before['history']
    preview = screenshot(page)
    assert original != preview
    page.evaluate("studio.ai.discard()")
    assert original == screenshot(page)
    result = page.evaluate("r=>studio.ai.apply(r)", dict(REQUEST, revision=before['revision']))
    assert result['revision'] == before['revision']+1
    page.evaluate('studio.seek(.5)')
    assert preview == screenshot(page)
    stale = page.evaluate("""async r=>{
        try {await studio.ai.apply(r);return false;}
        catch(e){return e.message.includes('版本冲突')}
    }""", dict(REQUEST, revision=before['revision']))
    assert stale
    saved = folder/'saved.json'
    saved.write_text(json.dumps(page.evaluate("studio.snapshot()"), ensure_ascii=False), encoding='utf-8')
    page.evaluate("studio.dispatch({op:'undo'})")
    page.evaluate("studio.seek(.5)")
    assert screenshot(page) == original
    page.evaluate("studio.dispatch({op:'redo'})")
    page.evaluate("studio.seek(.5)")
    assert screenshot(page) == preview
    page.close()
    player = folder/'player.html'
    pack(saved, player)
    page = open_page(browser, player, [420, 420])
    assert page.evaluate("!studio.ai")
    page.evaluate("studio.seek(.5)")
    assert screenshot(page) == preview
    page.close()
    return dict(chrome=browser.version, previewApply=True, undoRedo=True, staleRejected=True,
                isolatedPlayer=True, editorBytes=editor.stat().st_size, playerBytes=player.stat().st_size)


def guided_arm():
    model=json.loads((HERE/'examples/ai-arm.svgrig.json').read_bytes())
    model['source']['svg'].append(['g',{'id':'mount','transform':'translate(11,18) rotate(17)'},
        ['g',{'id':'moving','transform':'scale(.8,1.1)'},
            ['path',{'id':'curve','d':'M3 4 Q37 -20 60 30 T120 20','stroke':'red','fill':'none'}]]])
    model['rig'].update(parameters={'turn':{'min':-45,'max':45}},bones=[
        dict(id="base",x=10,y=15,angle=0,length=40,drivers={'angle':[dict(parameter='turn',gain=1)]}),
        dict(id="tip",x=55,y=15,angle=20,length=50,parent="base"),
        dict(id="star",x=0,y=0,angle=0,length=8)],
        skins=[dict(id='a',target='mount',weights={'base':1}),dict(id='b',target='moving',weights={'tip':1})],
        constraints=[dict(id='orbit',type='path',path='curve',bones=['star'],position=35,positionMode='percent')])
    model['pose']['turn']=0
    model['animation']['tracks']['turn']=[[0,0],[.5,32],[1,-40]]
    return model


def guided(folder, browser):
    model=guided_arm()
    project=folder/'guide.json'
    project.write_text(json.dumps(model),encoding='utf-8')
    times=[0,.75,.25,1,.5,.02,.98,.5]
    cmd=['node',str(HERE/'cli.mjs'),'ai',str(project),'sample',json.dumps(dict(times=times,bones=['star']))]
    frames=json.loads(subprocess.check_output(cmd))['rows']
    html=folder/'guide.html'
    pack(project,html)
    page=open_page(browser,html,[720,480])
    actual=page.evaluate("ts=>ts.map(t=>studio.seek(t).modeling.bones.star)",times)
    page.close()
    peak=max(abs(a-b) for row,measured in zip(frames,actual) for a,b in zip(row[1],measured))
    assert peak<.001,(peak,frames[0],actual[0])
    return peak


def run():
    with tempfile.TemporaryDirectory() as directory, sync_playwright() as api:
        browser = browser_for(api)
        try:
            stats=compare(Path(directory), browser)
            stats['nestedPathError']=guided(Path(directory),browser)
            return stats
        finally:
            browser.close()


if __name__ == '__main__':
    print(json.dumps(run()))
