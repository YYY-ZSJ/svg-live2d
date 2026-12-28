"""用本机浏览器离线检查生成的模型台。不写入技能或用户的导出目录。"""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
EXAMPLE = HERE.parent / 'assets/example.json'

def save(page, button):
    with page.expect_download() as event:
        page.click('#' + button)
    return event.value.path().read_bytes()

def paths(page, side):
    return page.locator('#posed' + side + ' path').evaluate_all(
        "nodes=>nodes.map(n=>n.getAttribute('d'))")

def load(page, content):
    page.set_input_files('#file', dict(name='check.json', mimeType='application/json', buffer=content))
    page.wait_for_function("document.querySelector('#notice').textContent.startsWith('已载入')")

def drag_both(page):
    panel = page.locator('#drawings [data-which="L"]')
    original = json.loads(save(page, 'parameters'))
    for dx, dy in [(1, 0), (0, -3)]:
        panel.scroll_into_view_if_needed()
        region = panel.bounding_box()
        x = int(region['x'] + region['width'] / 2)
        y = int(region['y'] + region['height'] / 2)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy)
        page.mouse.up()
        result = json.loads(save(page, 'parameters'))
        for role in ('right', 'left'):
            original[role]['turn'] -= dx
            original[role]['tilt'] -= dy
        assert result == original, '联动拖动破坏了两手原有的角度差'

def test_page(page, folder):
    page.goto((folder / '双手模型台.html').resolve().as_uri())
    page.wait_for_selector('#strip button:nth-child(24)')
    for button, file in [('parameters', '双手参数.json'), ('motion', '独立双手.motion.json'),
                         ('vector', '独立双手.svg'), ('placed', '肘腕定位.svg')]:
        if button == 'placed' and page.is_hidden('#placed'):
            assert not (folder / file).exists()
            continue
        assert save(page, button) == (folder / file).read_bytes(), file

    sample = EXAMPLE.read_bytes()
    load(page, sample)
    page.click('#attachment summary')
    page.wait_for_selector('#placement path')
    assert page.locator('#placement circle').count() == 4
    result = page.evaluate((HERE / 'movement.js').read_text('utf8'), json.loads(sample))
    print('实时挂接', result)
    page.click('#attachment summary')
    drag_both(page)
    page.click('#bones')
    page.wait_for_function("document.querySelectorAll('#structure circle').length === 42")

    page.click('[data-side=L]')
    page.locator('#presets button').nth(1).click()
    page.wait_for_function("document.querySelector('#spread').valueAsNumber === .94")
    before, other = paths(page, 'L'), paths(page, 'R')
    page.locator('#thumbFan').evaluate("e=>{e.value='.41';e.dispatchEvent(new Event('input'))}")
    page.wait_for_function("d=>document.querySelector('#posedL path').getAttribute('d')!==d", arg=before[0])
    changed = paths(page, 'L')
    assert paths(page, 'R') == other
    config = save(page, 'parameters')
    right = json.loads(config)['right']
    assert right['thumbFan'] == .41 and right['spread'] == .94
    page.click('#initial')
    load(page, config)
    page.wait_for_function("d=>document.querySelector('#posedL path').getAttribute('d')===d", arg=changed[0])
    assert paths(page, 'L') == changed and paths(page, 'R') == other
    assert save(page, 'parameters') == config
    page.set_viewport_size({'width': 375, 'height': 812})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dir', required=True, type=Path)
    parser.add_argument('--channel', choices=['chrome', 'msedge'], default='chrome')
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError('检查需要 Python 开启断言，请去掉 -O')
    errors = []
    with sync_playwright() as engine:
        browser = engine.chromium.launch(channel=args.channel)
        page = browser.new_page(offline=True, accept_downloads=True)
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(e.stack[:250]))
        page.on('request', lambda r: errors.append(r.url[:96]) if r.url.startswith(('http:', 'https:')) else None)
        test_page(page, args.dir)
        browser.close()
    assert not errors, errors
    print('已核对离线模型台、导出、单手调整、保存复开与窄屏布局。')

if __name__ == '__main__':
    main()
