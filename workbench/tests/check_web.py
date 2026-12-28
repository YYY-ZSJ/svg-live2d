"""使用 Playwright 复查公开工作台。传入解压目录，或通过 --url 指定站点入口。"""
import argparse
import json
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

from playwright.sync_api import sync_playwright

TABS = ('home', 'showcase', 'tools', 'skills', 'library', 'labs', 'guide', 'star')
WIDTHS = (320, 390, 535, 740, 741, 920, 1110, 1280, 1440, 1920)


def tab(page, key):
    page.locator(f'.rail [data-key="{key}"]').click()


def layouts(page):
    for key in TABS:
        tab(page, key)
        for width in WIDTHS:
            page.set_viewport_size({'width': width, 'height': 850})
            bad = page.locator('#desk').evaluate("""desk => {
              const selectors=['.rail nav','.work','header','#content','.tool-card','.skill','.film','.quick-card'];
              return selectors.filter(s=>[...desk.querySelectorAll(s)].some(n=>n.scrollWidth>n.clientWidth+1));
            }""")
            assert not bad, (key, width, bad)
    page.set_viewport_size({'width': 1440, 'height': 900})


def play(page, row):
    page.locator(f'[data-film="{row["id"]}"] .still').click()
    player = page.locator('#detail video')
    video = player.element_handle()
    page.wait_for_function('v=>v.currentTime>0 || v.error', arg=video)
    src, width, height, duration, error = video.evaluate(
        'v=>[v.currentSrc,v.videoWidth,v.videoHeight,v.duration,v.error?.code]')
    assert not error and unquote(urlsplit(src).path).endswith('/'+row['video']), (row['id'], error)
    assert (width, height) == (row['width'], row['height']), row['id']
    assert abs(duration-row['seconds']) < .15, row['id']
    page.locator('#detail [data-op="dismiss"]').click()
    player.wait_for(state='detached')
    assert video.evaluate('v=>v.paused&&!v.hasAttribute("src")'), row['id']


def gallery(page, data):
    tab(page, 'showcase')
    films = data['films'] + [p for p in data['projects'] if p.get('video')]
    keys = page.locator('[data-film]').evaluate_all("""async nodes=>{
      await Promise.all(nodes.map(n=>{
        const img=n.querySelector('img:not(.backdrop)');img.loading='eager';return img.decode();
      }));
      return nodes.map(n=>n.dataset.film);
    }""")
    assert keys == [row['id'] for row in films] and len(set(keys)) == 19, keys
    assert len({row['video'] for row in films}) == len(keys)
    for label in ('召唤动画', '木偶动画', 'Studio 示例', '全部'):
        page.locator(f'[data-op="film-filter"][data-key="{label}"]').click()
        assert page.locator('.reel').count() > 0, label
    page.locator('#query').fill(films[0]['title'])
    page.locator('.reel .bookmark').first.click()
    tab(page, 'star')
    assert page.locator('.reel').count() == 1
    tab(page, 'showcase')
    for row in films:
        play(page, row)
    return len(keys)


def editor(page, tools):
    tab(page, 'home')
    page.wait_for_function('()=>window.studio?.ai && document.querySelector("#deskOpen")')
    page.locator('.start-links [data-op=portrait]').click()
    page.wait_for_function('()=>studio.ai.info().face?.blink')
    revision = page.evaluate('studio.ai.info().revision')
    page.locator('#deskOpen').click()
    page.locator('[data-op=tool][data-key=ai]').first.click()
    page.locator('#detail [data-op=ai]').click()
    for op in ('ai-sample', 'try', 'discard', 'try', 'apply', 'undo', 'redo', 'ai-close'):
        page.locator(f'#assist [data-op="{op}"]').click()
    assert page.evaluate('studio.ai.info().revision') == revision + 3
    targets = [tool for tool in tools if tool.get('find')]
    assert targets
    for tool in targets:
        page.locator('#deskOpen').click()
        tab(page, 'tools')
        page.locator(f'.tool-card [data-key="{tool["id"]}"]').click()
        page.locator('#detail [data-op=find]').click()
        assert page.locator('#toolSearch').input_value() == tool['find']
        assert page.locator('#toolResults button').count() > 0, tool['id']
        page.keyboard.press('Escape')
    return len(targets)


def check(browser, url, root):
    page = browser.new_page(offline=bool(root), service_workers='block')
    errors = []
    base = urljoin(url, './')

    def restrict(route):
        target = route.request.url
        if target.startswith((base, 'data:', 'blob:', 'about:')):
            route.continue_()
        else:
            errors.append('请求超出应用目录')
            route.abort()

    page.route('**/*', restrict)
    page.on('pageerror', lambda exc: errors.append(str(exc)[:200]))
    page.on('response', lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    page.goto(url, wait_until='domcontentloaded')
    page.locator('.hero-art').wait_for()
    assert page.locator('.get-studio').count() == int(not root)
    data = (json.loads((root/'Desk/catalog.json').read_bytes()) if root else
            page.evaluate("async()=> (await fetch('Desk/catalog.json')).json()"))
    page.evaluate("location.hash='showcase/summon'")
    active = page.locator('.rail [aria-current=page][data-key=showcase]')
    active.wait_for()
    assert active.evaluate("node=>node.matches(':focus')"), '分类直达焦点不在当前页'
    layouts(page)
    films = gallery(page, data)
    tools = editor(page, data['tools'])
    assert not errors, errors[:5]
    return dict(version=data['version'], layouts=len(TABS)*len(WIDTHS), films=films, tools=tools)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('root', nargs='?', type=Path, help='含 index.html 的应用目录')
    source.add_argument('--url', help='HTTP 或 HTTPS 应用目录或 index.html，可包含站点子路径')
    parser.add_argument('--chrome', type=Path, help='Chrome 或 Chromium 可执行文件，默认使用 Playwright Chromium')
    args = parser.parse_args()
    if args.root:
        url = (args.root/'index.html').resolve(strict=True).as_uri()
    else:
        target = urlsplit(args.url)
        if target.scheme not in ('https','http') or not target.netloc:
            parser.error('--url 必须是 HTTP 或 HTTPS 地址')
        path = target.path if target.path.endswith(('/', '.html')) else target.path+'/'
        url = target._replace(path=path, fragment='').geturl()
    with sync_playwright() as api:
        browser = api.chromium.launch(executable_path=args.chrome, headless=True)
        print(json.dumps(check(browser, url, args.root)))


if __name__ == '__main__':
    main()
