"""Exercise a real scene offline with Chromium touch input and compare renders across viewports."""
import argparse
import json
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright,expect
from observe import HERE,browser_for
from test_scene_recovery import load,hash_frame

SIZES=[(390,844),(320,710),(844,390),(768,1024),(895,544),(600,360),
       (660,800),(540,780),(712,884),(812,375),(900,700),(1280,800)]
LAYOUT="""()=>[...document.querySelectorAll('html,header,footer,aside,article,.row,.row button,#panes,dialog[open]')]
  .filter(n=>n.scrollWidth>n.clientWidth+1)
  .map(n=>[n.id||n.tagName,n.scrollWidth-n.clientWidth])"""


def viewport(page,w,h):
    page.set_viewport_size(dict(width=w,height=h))
    for key in (['cut','assets','inspect'] if w<900 else ['cut']):
        if w<900:page.tap('[aria-controls="'+key+'"]')
        expect(page.locator('#'+key)).to_be_visible()
        assert not page.evaluate(LAYOUT),(w,h,key,page.evaluate(LAYOUT))
        assert page.evaluate('document.documentElement.scrollHeight<=innerHeight+1')
        assert page.locator('#frame').bounding_box()['width']>100
    if w>=900:
        for name in ('assets','inspect'):expect(page.locator('#'+name)).to_be_visible()
    else:
        for tab in ('camera','background','sound','captions','actor'):
            page.tap('[data-tab="'+tab+'"]')
            assert not page.evaluate(LAYOUT),(w,h,tab,page.evaluate(LAYOUT))
        page.tap('[aria-controls="cut"]')
    assert page.locator('#timeline').evaluate('t=>t.getBoundingClientRect().bottom<=innerHeight+1'),(w,h)
    for button in ('settings','recovery','export'):
        page.tap('#'+button)
        expect(page.locator('dialog[open]')).to_be_visible()
        assert not page.evaluate(LAYOUT),(w,h,button,page.evaluate(LAYOUT))
        page.tap('dialog[open] [data-close]')


def gestures(page):
    client=page.context.new_cdp_session(page)
    def send(kind,*points):
        client.send('Input.dispatchTouchEvent',{'type':'touch'+kind,
            'touchPoints':[{'x':x,'y':y,'id':i+1} for i,(x,y) in enumerate(points)]})
    box=page.locator('#frame').bounding_box()
    x=box['x']+.45*box['width'];y=box['y']+.45*box['height']
    start=(x,y);end=(x+30,y+9)
    def pose():return page.evaluate('sceneDesk.observe().actors[0].mat')
    rest=pose()
    send('Start',start);send('Move',end)
    first=pose()
    assert first!=rest
    send('Start',end,(x-30,y-24));send('Move',end,(x-55,y+15))
    assert pose()==first
    send('Cancel')
    expect(page.locator('#undo')).to_be_disabled()
    assert pose()==rest
    send('Start',start);send('Move',end)
    page.evaluate('sceneDesk.seek(11)');send('End')
    expect(page.locator('#undo')).to_be_disabled()
    page.evaluate('sceneDesk.seek(10)')
    assert pose()==rest
    send('Start',start);send('Move',end);send('End')
    expect(page.locator('#undo')).to_be_enabled()
    assert pose()==first
    page.tap('#undo')
    expect(page.locator('#undo')).to_be_disabled()
    assert pose()==rest,(pose(),rest)
    page.tap('#redo')
    expect(page.locator('#undo')).to_be_enabled()
    assert pose()==first,(pose(),first)
    page.tap('#undo')
    expect(page.locator('#undo')).to_be_disabled()
    # A second finger must not change the timeline position or terminate the first drag.
    bar=page.locator('#timeline').bounding_box()
    at=lambda f:(bar['x']+f*bar['width'],bar['y']+12)
    send('Start',at(.2))
    frame=page.evaluate('sceneDesk.observe().frame')
    send('Start',at(.2),at(.85));send('Move',at(.2),at(.61))
    assert page.evaluate('sceneDesk.observe().frame')==frame
    send('Cancel')
    send('Start',at(.23));send('Move',at(.41));send('End')
    loc=page.evaluate('sceneDesk.observe().frame')
    page.tap('#next')
    expect(page.locator('#clock')).to_contain_text('/ '+str(loc+1)+' f')
    client.detach()


def run(film,out):
    out.mkdir(parents=True)
    file=out/'cut.html'
    subprocess.run(['node',HERE/'cli.mjs','scene',film,file],cwd=HERE,check=True,stdout=subprocess.DEVNULL)
    with sync_playwright() as api,browser_for(api) as browser:
        ctx=browser.new_context(offline=True,has_touch=True,is_mobile=True)
        errors=[]
        ctx.on('weberror',lambda e:errors.append(str(e.error)[:180]))
        page=load(ctx,file)
        page.evaluate('sceneDesk.seek(95)')
        proof=hash_frame(page,95)
        for w,h in SIZES:
            viewport(page,w,h)
            if w in (320,600,844,1280):page.screenshot(path=out/(str(w)+'.png'))
            assert hash_frame(page,95)==proof,(w,h)
        page.set_viewport_size(dict(width=390,height=844))
        page.evaluate('sceneDesk.seek(10)')
        gestures(page)
        page.tap('#recovery')
        expect(page.locator('#savedEdits option')).to_have_count(1)
        ctx.close();assert not errors,errors
        report=dict(browser=browser.version,viewports=SIZES,frame=95,pngSha256=proof,
                    chromiumTouch=True,secondaryIgnored=True,cancel=True,seekWhileDragging=True,undoRedo=True)
    (out/'proof.json').write_text(json.dumps(report)+'\n','utf8',newline='\n')
    print(report)


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('film',type=Path,help='三幕月下会合工程')
    cli.add_argument('output',type=Path)
    a=cli.parse_args()
    run(a.film.resolve(),a.output.resolve())
