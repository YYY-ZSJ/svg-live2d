"""断网检查陌生画稿作品台的局部对照、成片、命令重放、下载与重开。"""
import argparse
import hashlib
from urllib.parse import urlsplit
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageChops

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))
from observe import sync_playwright
from verify_showcase_pages import SAMPLE, visit
from verify_workshop import fields_match, time_link, workshop_browser, workshop_page

WIDTHS = (320,390,768,940,1180,1440)


def read(path):
    return json.loads(path.read_bytes())


def check_links(page, folder):
    links = page.locator('a').evaluate_all('links => links.map(a=>a.getAttribute("href"))')
    for href in links:
        link=urlsplit(href)
        assert not link.scheme and not link.netloc and link.path,href
        name=link.path
        path = (folder / name).resolve()
        assert folder in path.parents and path.is_file(), name
    assert not page.evaluate('window.captureRequests')
    return set(links)


def save_file(page, selector, path):
    with page.expect_download() as download:
        page.locator(selector).click()
    download.value.save_as(path)


def stage(page, folder, out, card):
    current = page.locator('#time')
    page.locator('#toggle').click()
    page.wait_for_function("t=>+document.querySelector('#time').value!==t", arg=card['at'])
    page.locator('#toggle').click()
    page.locator('#detail').click()
    assert page.locator('#focus').get_attribute('aria-pressed') == 'true'
    t = current.input_value()
    assert abs(float(t) - card['at']) <= .001
    links = set()
    for key in ('complete','start','draft','complete'):
        page.locator('#versions [value='+key+']').click()
        assert current.input_value() == t
        links.update(check_links(page,folder.parent))
        png = page.locator('#canvas').screenshot(animations='disabled')
        path = out / (key+'.png')
        if path.exists():
            assert path.read_bytes() == png, '连续切换后没有还原相同像素'
            continue
        path.write_bytes(png)
        if key == 'start':
            assert page.locator('#editor').is_hidden()
            save_file(page, '#original', out/'source.svg')
            assert (out/'source.svg').read_bytes() == (folder/'base.svg').read_bytes()
            continue
        variant = (key == 'draft') != card['reverse']
        actual = 'variant' if variant else 'project'
        editor = 'variant-editor.html' if variant else 'editor.html'
        assert page.locator('#editor').get_attribute('href') == card['id']+'/'+editor
        time_link(page,'editor',folder/editor,card['at'])
        dest = out / (key+'.json')
        save_file(page, '#project', dest)
        assert dest.read_bytes() == (folder/(actual+'.svgrig.json')).read_bytes()
    before, after = [Image.open(out/(key+'.png')).convert('RGB') for key in ('complete','draft')]
    box = ImageChops.difference(before,after).getbbox()
    assert box, '改前与改后的局部画面没有区别'
    page.locator('#focus').click()
    return links,box


def movie(page, card, folder):
    page.locator('#film').click()
    page.wait_for_function('document.querySelector("video").currentTime>0')
    width,height,seconds = page.locator('video').evaluate('v=>[v.videoWidth,v.videoHeight,v.duration]')
    fps=card['movieSize'][2]
    assert [width,height]==card['movieSize'][:2] and round(seconds*fps)==round(card['duration']*fps)
    variant=(card['movieVersion']=='after')!=card['reverse']
    filename='variant-editor.html' if variant else 'editor.html'
    count=round(seconds*fps)
    def settled(i):
        page.wait_for_function("""i=>{
          const v=document.querySelector('video');
          return !v.seeking && v.readyState>=2 && document.querySelector('#filmClock').textContent.startsWith('F'+i+' ');
        }""",arg=i)
        assert page.locator('#previous').is_disabled()==(i==0)
        assert page.locator('#next').is_disabled()==(i==count-1)
    for i in (0,round(card['at']*fps),count-1):
        page.locator('video').evaluate('(v,t)=>{v.pause();v.currentTime=t}',(i+.25)/fps)
        settled(i)
        if i not in (0,count-1):
            for button,offset in [('next',1),('previous',0)]:
                page.locator('#'+button).click()
                settled(i+offset)
        time_link(page,'filmEdit',folder/filename,i/fps)
    page.locator('video').evaluate('v=>{v.pause();v.currentTime=v.duration*.9}')
    settled(int(count*.9))
    page.keyboard.press('Escape')
    page.locator('dialog').wait_for(state='hidden')
    page.wait_for_function("document.activeElement.id==='film'&&!document.querySelector('video').hasAttribute('src')")
    return [width,height,seconds]


def check_layout(page,out):
    for width in WIDTHS:
        page.set_viewport_size(dict(width=width,height=860))
        assert page.evaluate("""()=>{
          const box=id=>document.querySelector(id).getBoundingClientRect();
          return document.documentElement.scrollWidth<=innerWidth && box('#canvas').width>200 &&
            box('#canvas').bottom<box('#time').top && box('.viewer').bottom<=box('#method').top;
        }"""), width
        if width in (320,390):
            page.locator('#tasks [value=repair]').click()
            page.locator('#method summary').click()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            page.locator('#method summary').click()
            page.locator('#tasks [value=query]').click()
        if width in (390,1180):
            page.evaluate('window.scrollTo(0,0)')
            page.screenshot(path=out/f'{width}.png',full_page=True)
    page.set_viewport_size(dict(width=1180,height=860))


def tasks(page,folder,out,links):
    for action in ('query','repair','steps'):
        page.locator('#tasks [value='+action+']').click()
        assert page.locator('#save').is_disabled()
        links.update(check_links(page,folder.parent))
        request=out/(action+'-request.json')
        save_file(page,'#recipe',request)
        assert request.read_bytes()==(folder/('answer.json' if action=='steps' else action+'.json')).read_bytes()
        page.locator('#run').click()
        status = page.locator('#result')
        assert status.inner_text() and not page.locator('#result.error').count(),status.inner_text()
        if action == 'query':
            assert page.locator('#save').is_disabled()
            (out/'query.json').write_text(page.locator('#reply').inner_text(),'utf8')
        else:
            save_file(page,'#save',out/(action+'.json'))
        (out/(action+'.txt')).write_text(page.locator('#command').inner_text(),'utf8')
    page.locator('#bytes').click()
    assert 'UTF-8' in page.locator('#costTitle').inner_text()
    page.locator('#bytes').click()


def editor(page,folder,out,card):
    times = [0,card['at'],card['duration']*.75,card['duration'],card['at']]
    for file in ('variant-editor.html','editor.html'):
        visit(page,folder,file)
        samples = page.evaluate(SAMPLE,times)
        assert samples[1]==samples[-1] and not any(s['folded'] for s in samples), file
        source = folder / ('project.svgrig.json' if file=='editor.html' else 'variant.svgrig.json')
        fields_match(page.evaluate('studio.snapshot()'),read(source),file)
        assert not page.evaluate('window.captureRequests')
    page.locator('#file').set_input_files(out/'repair.json')
    page.wait_for_function('v=>studio.snapshot().revision===v',arg=read(out/'repair.json')['revision'])
    fields_match(page.evaluate('studio.snapshot()'),read(out/'repair.json'),'编辑器重开')
    page.evaluate("studio.dispatch({op:'undo'})")
    rollback = page.evaluate('studio.snapshot()')
    before = read(out/'complete.json')
    for key in ('source','rig','animation','pose','view'):
        assert rollback[key]==before[key],key
    page.evaluate("studio.dispatch({op:'redo'})")
    fields_match(page.evaluate('studio.snapshot()'),read(out/'repair.json'),'编辑器重做')
    page.goto((folder/'player.html').as_uri()+'?render=svg&autoplay=0')
    page.wait_for_function('!!window.svgLive2D')
    assert page.evaluate(SAMPLE,times)==samples
    assert not page.evaluate('window.captureRequests')


def cli(folder,out,card):
    # 仿照解压目录重放，仅接受作品台内置的三条固定形式，绝不把页面字符串传给 shell。
    base='variant.svgrig.json' if card['reverse'] else 'project.svgrig.json'
    for action in ('query','repair','steps'):
        verb='find' if action=='query' else 'do'
        source='base.svg' if action=='steps' else base
        recipe='answer.json' if action=='steps' else action+'.json'
        rel='art-desk/'+card['id']+'/'
        line='node studio/cli.mjs ai '+rel+source+' '+verb+' '+rel+recipe
        command=['node',STUDIO/'cli.mjs','ai',folder/source,verb,folder/recipe]
        if verb=='do':
            line+=' --out '+card['id']+'-'+action+'.svgrig.json --brief'
            project=out/(action+'-cli.json')
            command.extend(['--out',project,'--brief'])
        assert line==(out/(action+'.txt')).read_text('utf8')
        reply=json.loads(subprocess.check_output(command))
        if verb=='find':
            assert reply==read(out/'query.json') and reply['total']
        else:
            fields_match(read(project),read(out/(action+'.json')),action)


def review(page,build,out):
    url=(build/'index.html').as_uri()
    page.goto(url)
    page.wait_for_selector('#canvas>div')
    cards=page.locator('#cards').evaluate("""e=>JSON.parse(e.textContent).map(c=>({
      id:c.id,at:c.at,reverse:!!c.reverse,movieVersion:c.movieVersion,movieSize:c.movieSize,duration:c.after.animation.duration}))""")
    expected={'wave','portrait','robot','dance'}
    if (build/'parrot').is_dir():expected.add('parrot')
    assert len(cards)==len(expected) and {c['id'] for c in cards}==expected
    rows=[]
    for card in cards:
        slug=card['id']
        folder,dest=build/slug,out/slug
        dest.mkdir()
        print('断网验收',slug,flush=True)
        page.goto(url+'#'+slug)
        page.wait_for_selector('#examples [value='+slug+'][aria-pressed=true]')
        check_layout(page,dest)
        frame=movie(page,card,folder)
        links,delta=stage(page,folder,dest,card)
        tasks(page,folder,dest,links)
        editor(page,folder,dest,card)
        cli(folder,dest,card)
        if slug=='parrot':
            for name in ('evidence.json','audit.json'):
                assert (folder/name).read_bytes()==(STUDIO/'examples/artist-parrot'/name).read_bytes()
            req=(folder/'audit.json').read_text('utf8')
            call=['node',STUDIO/'cli.mjs','ai',dest/'repair-cli.json','see','--audit',req,'--brief']
            audit=json.loads(subprocess.check_output(call))['audit']
            assert audit['passed'] and audit['frames']==278,audit
        rows.append(dict(**card,links=sorted(links),film=frame,localDifference=delta,
                         sha256=hashlib.sha256((folder/'base.svg').read_bytes()).hexdigest()))
    return rows


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--gpu',action='store_true')
    args=parser.parse_args()
    args.output.mkdir(parents=True)
    with sync_playwright() as api, workshop_browser(api,args.gpu) as browser:
        p,errors=workshop_page(browser)
        report=review(p,args.build.resolve(),args.output.resolve())
        assert not errors, errors
        result=dict(chrome=browser.version,gpu=args.gpu,widths=WIDTHS,cards=report)
    (args.output/'proof.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),'utf8')
