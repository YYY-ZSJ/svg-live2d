"""离线打开创作台与独立成品，验证交互、换装和角色独立性，留下可检查的 PNG。"""
import argparse
import json
from pathlib import Path

from observe import CHROME_FLAGS, browser_for, sync_playwright
from verify_showcase_pages import landing, tools, projects
from test_project_entry import check_entry


def check_avatar(p,build,out):
    p.goto((build / 'avatar/demo.html').as_uri())
    p.wait_for_function('!!window.avatar')
    p.wait_for_function('avatar.observe().pose.open>.8')
    p.screenshot(path=out / 'avatar.png')
    box = p.locator('#stage').bounding_box()
    x, y = box['x'] + box['width'] * .5, box['y'] + box['height'] * .5
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + box['width'] * .44, y - box['height'] * .38, steps=6)
    p.wait_for_function('avatar.observe().pose.gaze>.7&&avatar.observe().pose.pitch<-.5')
    p.mouse.up()
    p.wait_for_function('Math.abs(avatar.observe().pose.gaze)<.03')
    if p.locator('#audio').is_enabled():
        p.locator('#audio').click()
        p.wait_for_function("document.querySelector('#audio').textContent==='关闭语音'")
        p.locator('#audio').click()
    p.locator('#pause').click()
    hidden = p.evaluate("""()=>{
      const a=avatar;
      a.input('verify',{blink:1,joy:1,closed:1,open:1});
      a.update(.1);
      function visible(id){
        for(let n=a.svg.getElementById(id);n&&n!==a.svg;n=n.parentNode){
          const s=getComputedStyle(n);
          if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false;
        }
        return true;
      }
      return ['iris0','iris1','mouth'].filter(visible);
    }""")
    assert not hidden, hidden


def check_game(p,build,out):
    p.goto((build / 'game/demo.html').as_uri())
    p.wait_for_function('!!window.scout')
    p.keyboard.press('l')
    p.wait_for_function("scout.observe().modeling.activeBones.includes('cloth3')")
    p.keyboard.press('j')
    p.wait_for_function("document.querySelector('output').textContent.includes('命中 1 次')")
    p.screenshot(path=out / 'game.png')
    p.keyboard.press('k')
    p.keyboard.press('l')
    p.wait_for_function("!scout.observe().modeling.activeBones.includes('cloth3')")
    assert p.evaluate("scout.attachment('blade',{screen:true}).point.every(Number.isFinite)")


def inspect_build(build, out, gpu=False):
    assert (build / 'game/phaser-actor.mjs').is_file()
    assert (build / 'avatar/performance-audio.mjs').is_file()
    assert (build / 'avatar/performance-wav.mjs').is_file()
    errors = []
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as api:
        flags=[x for x in CHROME_FLAGS if x!='--disable-gpu']
        browser=api.chromium.launch(channel='chrome',args=flags) if gpu else browser_for(api)
        context = browser.new_context(viewport={'width': 1180, 'height': 810}, device_scale_factor=1, offline=True)
        p = context.new_page()
        p.set_default_timeout(8000)
        p.on("pageerror", lambda error: errors.append(str(error)[:350]))
        p.on("request", lambda req: errors.append(req.url) if req.url.startswith(('http:', 'https:')) else None)
        visited=[]
        p.on("framenavigated",lambda f:visited.append(f.url) if f==p.main_frame else None)
        context.add_init_script("""window.captureRequests=0;
          if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{
            window.captureRequests++;throw Error('验收页不应自行申请设备');
          }""")
        assets=landing(p,build,out)
        check_entry(p,build/'start.html',out)
        tools(p,build,out,assets)
        check_avatar(p,build,out)
        if (build/'game/demo.html').exists():
            check_game(p,build,out)
        results=projects(p,build,assets,gpu)
        exercises=[]
        if assets.get('exercises'):
            from verify_workshop import check_workshop
            exercises=check_workshop(p,build,out)
            assert [r['id'] for r in exercises]==[e['id'] for e in assets['exercises']]
        pages={v.split('?')[0].split('#')[0] for v in visited if v.startswith('file:')}
        # Source templates contain build-time placeholders. Exercise the pages built from them.
        expected={f.as_uri() for f in build.rglob('*.html') if out not in f.parents and build/'source' not in f.parents}
        assert pages==expected, (expected-pages,pages-expected)
        summary=dict(chrome=browser.version,downloads=assets['downloads'],exercises=len(exercises),pages=len(pages),visits=len(visited),network='offline',errors=errors)
        (out/'verified.json').write_text(json.dumps(dict(**summary,projects=results),indent=2,ensure_ascii=False)+'\n',encoding='utf8')
        browser.close()
        assert not errors, errors
        print(json.dumps(summary))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--gpu',action='store_true')
    args = parser.parse_args()
    inspect_build(args.build.resolve(), args.out.resolve(),args.gpu)
