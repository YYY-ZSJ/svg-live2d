"""从发行目录断网逐页检查示例、练习、独立工具和音视频。"""
import json
from pathlib import Path
from tempfile import TemporaryDirectory


def check_downloads(page,folder):
    """Click the real links, including the ones behind collapsed details."""
    from playwright.sync_api import TimeoutError as DownloadTimeout
    url=page.url
    links=page.locator('a[download][href]:not([hidden])').all()
    assert links,'页面缺少下载入口'
    for link in links:
        group=link.evaluate("a=>a.closest('[hidden]')?.id")
        if group:
            toggle=page.locator(f'button[aria-controls="{group}"]')
            toggle.click()
        href=link.get_attribute('href')
        target=(folder/href).resolve()
        assert target.is_relative_to(folder.resolve()) and target.is_file(),href
        try:
            with page.expect_download(timeout=10000) as saved:
                link.click()
        except DownloadTimeout as e:
            raise AssertionError(f'等待下载超时 {href}，当前页面 {page.url}') from e
        assert page.url==url,href
        assert saved.value.suggested_filename==target.name,href
        assert saved.value.path().read_bytes()==target.read_bytes(),href
        saved.value.delete()
        if group:toggle.click()
    return len(links)


def landing(p,build,out):
    p.goto((build/'index.html').as_uri())
    p.wait_for_selector('#preview>div')
    catalog = p.evaluate("""()=>{
        const {cards,...extras}=JSON.parse(document.querySelector('#data').textContent);
        return {...extras,cards:cards.map(({model,...card})=>({...card,name:model.title,duration:model.animation.duration}))};
    }""")
    for href in p.locator('a').evaluate_all("links=>links.map(a=>a.getAttribute('href'))"):
        if not href.startswith('#'):
            target = (build/href.split('#')[0]).resolve()
            assert build in target.parents and target.is_file(),href
    cards = catalog['cards']
    assert len(cards)==len({c['id'] for c in cards})==p.locator('article').count()
    p.get_by_label('暂停预演').click()
    catalog['downloads']=check_downloads(p,build)
    for media in p.locator('#formats a[target="_blank"]').all():
        assert media.get_attribute('rel')=='noopener'
    p.get_by_label('预演位置').fill('0.4')
    assert p.locator('#clock').inner_text().startswith('0.40')
    for width in (320,390,760,940,1180):
        p.set_viewport_size(dict(width=width,height=810))
        p.wait_for_function("""()=>document.documentElement.scrollWidth<=innerWidth""")
        assert p.evaluate("""()=>{
          const art=document.querySelector('figure > div').shadowRoot.querySelector('svg').getBoundingClientRect();
          return art.height>0&&art.bottom<=document.querySelector('.time').getBoundingClientRect().top+1;
        }""")
        if width in (390,1180):
            p.screenshot(path=out/('phone.png' if width==390 else 'overview.png'))
    for c in cards:
        node=p.locator('[data-project="'+c['id']+'"]')
        node.scroll_into_view_if_needed()
        node.locator('.picture>div').wait_for()
        assert node.locator('.picture>div').evaluate("el=>el.shadowRoot.querySelector('svg').getBoundingClientRect().width>0")
        if c['id']=='elbow':
            node.get_by_text('更多').click()
            assert node.get_by_text('下载工程').is_visible()
            node.get_by_text('更多').click()
    p.locator('#groups').get_by_text('绑定',exact=True).click()
    p.locator('#search').fill('试刷')
    assert p.locator('article:visible').count()==1
    p.locator('article:visible .thumbnail').click()
    assert p.locator('#edit').get_attribute('href')=='elbow/editor.html'
    p.locator('#scrub').fill('1')
    p.screenshot(path=out/'elbow.png')
    p.locator('#search').fill('无匹配条目')
    p.locator('#reset').click()
    assert p.locator('article:visible').count()==len(cards)
    for c in cards[:3]:
        p.locator('.tabs').get_by_text(c['title'],exact=True).click()
        assert p.locator('#preview>div').count()==1
    if 'mp4' in catalog['film']['files']:
        p.locator('video').scroll_into_view_if_needed()
        p.wait_for_function("document.querySelector('video').readyState>=2")
        assert p.locator('video').evaluate('v=>v.videoWidth===1280&&v.videoHeight===720&&Math.abs(v.duration-8)<.1')
    return catalog


def tools(p,build,out,assets):
    p.goto((build/'stream.html').as_uri())
    p.wait_for_function('window.streamStudio?.stats().animationFrames>2')
    assert p.evaluate('streamStudio.stats().camera')=='off'
    assert p.evaluate('window.captureRequests')==0
    p.screenshot(path=out/'stream.png')
    p.goto((build/'scene/index.html').as_uri())
    p.wait_for_function('!!window.sceneDesk')
    assert p.evaluate('sceneDesk.info().frames')==assets['film']['frames']
    p.evaluate("sceneDesk.seek(sceneDesk.info().frames-1)")
    assert p.evaluate("sceneDesk.observe().frame")==assets['film']['frames']-1
    p.screenshot(path=out/'scene.png')
    if assets['psd']:
        p.goto((build/'psd.html').as_uri())
        p.wait_for_function('!!window.studio')
        panel=p.get_by_text('分层 PSD · 打开与更新',exact=True).locator('..')
        if not panel.evaluate('el=>el.open'):
            panel.locator('summary').first.click()
        if assets['psdPair']:
            panel.locator('input[type=file]').set_input_files(build/'base.psd')
            panel.locator('[data-open]').click()
            p.wait_for_function("studio.snapshot().source.name==='base.psd'")
            panel.locator('input[type=file]').set_input_files(build/'new.psd')
            panel.locator('[data-preview]').click()
            p.wait_for_function("!document.querySelector('[data-apply]').disabled")
            p.screenshot(path=out/'psd.png')


SAMPLE="""times=>times.map(t=>{
    if(window.studio)studio.seek(t);else svgLive2D.seek(t);
    const {pose,modeling:m}=window.studio?studio.observe():svgLive2D.actor.observe();
    const numbers=[...Object.values(pose),...Object.values(m.bones).flat()];
    if(!numbers.every(Number.isFinite))throw Error('非法姿态数值 '+t);
    return {pose,bones:m.bones,slots:m.slots,folded:m.folded};
})"""


def visit(p,folder,name):
    p.goto((folder/name).as_uri())
    p.wait_for_function('!!window.studio')
    p.evaluate('studio.pause()')


def round_trip(p,build,folder,card):
    times=[0,card['time'],card['duration']*.7,card['duration'],card['time']]
    visit(p,folder,'editor.html')
    samples=p.evaluate(SAMPLE,times)
    assert samples[1]==samples[-1],card['id']
    with TemporaryDirectory() as tmp:
        with p.expect_download() as task:
            p.locator('#save').click()
        saved=Path(tmp)/'saved.svgrig.json'
        task.value.save_as(saved)
        project=json.loads(saved.read_text(encoding='utf8'))
        original=json.loads((folder/'project.svgrig.json').read_text(encoding='utf8'))
        for key in ('rig','animation','source','history','pose','resources'):
            assert original.get(key)==project.get(key),(card['id'],key)
        visit(p,build,'start.html')
        p.locator('#file').set_input_files(saved)
        p.wait_for_function('s=>studio.snapshot().title===s',arg=card['name'])
        assert samples==p.evaluate(SAMPLE,times),('重新打开',card['id'])
    if card.get('starter'):
        visit(p,folder,'start.html')
        p.evaluate(SAMPLE,times)
    return samples


def projects(p,build,assets,gpu):
    results=[]
    for card in assets['cards']:
        name=card['id']
        print('检查',name,flush=True)
        folder=build/name
        samples=round_trip(p,build,folder,card)
        times=[0,card['time'],card['duration']*.7,card['duration'],card['time']]
        engines=[]
        for render in (['svg','webgl'] if gpu else ['svg']):
            p.goto((folder/'release.html').as_uri()+'?autoplay=0&render='+render)
            p.wait_for_function('!!window.svgLive2D')
            assert samples==p.evaluate(SAMPLE,times),(name,render)
            engines.append(p.locator('#engine').inner_text())
        if card.get('sdk'):
            visit(p,folder,'player.html')
            assert p.evaluate('studio.snapshot().history.entries.length')==0
            assert samples==p.evaluate(SAMPLE,times),('主轴',name)
            p.goto((folder/'index.html').as_uri())
            p.wait_for_function('!!window.svgLive2D')
            p.locator('#count').select_option('10')
            assert p.evaluate('svgLive2D.actors.length')==10
        assert engines==(['SVG','WebGL 2'] if gpu else ['SVG']),(name,engines)
        assert not any(x['folded'] for x in samples),name
        results.append(dict(name=name,engines=engines,samples=len(samples),starter=bool(card.get('starter')),
                            folds=[len(x['folded']) for x in samples]))
    return results
