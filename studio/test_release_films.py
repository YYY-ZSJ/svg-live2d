"""带短尾帧的自有 MP4，核验发行、送显、定位、回编、下载和拒收。"""
import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path

from PIL import Image

from export_movie import movie
from import_svg import import_project
from observe import browser_for, sync_playwright
from release import build, package_films
from test_release import validate_zip
from verify_workshop import time_link, workshop_page


def sample(root):
    svg=root/'折片.svg'
    svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120">'
                   '<path id="flag" fill="#419172" d="M0 0H160V120H0Z"/></svg>',encoding='utf8')
    model=import_project(svg)
    # 五帧，最后一帧仅 2 ms。若把所有定位一律推迟四分之一帧就会越过片尾。
    info=dict(width=160,height=120,fps=24,rate=48000,count=5,ticks=8096)
    model['animation']['duration']=info['ticks']/info['rate']
    project=root/'稿件.json'
    project.write_text(json.dumps(model,ensure_ascii=False),encoding='utf8')

    def frames(_):
        yield info
        for i in range(info['count']):
            out=BytesIO()
            Image.new('RGB',(160,120),(32*i,145,114)).save(out,'PNG')
            yield out.getvalue()

    def silence(*_):
        return dict(rate=info['rate'],frames=info['ticks'],silent=True)

    mp4=movie(root,silence,{},stream=frames)
    spec=dict(file=mp4.name,markers=[[0,'开始'],[.167,'结尾']],cover=.125,note='</script><b>纸</b> __DOWNLOAD__')
    item=dict(id='paper',project=project.name,source='自制',license='测试',movie=spec)
    return item,project


class FilmRelease(unittest.TestCase):
    def test_clock_and_edit(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve()
            item,project=sample(root)
            profile=root/'发行.json'
            profile.write_text(json.dumps(dict(title='纸上',projects=[item])),encoding='utf8')
            archive=root/'电影.zip'
            build(profile,archive)
            unpacked=root/'离线 搬迁'
            manifest=validate_zip(archive,unpacked)
            video=manifest['projects'][0]['movie']
            self.assertEqual((video['rate'],video['count'],video['cover'],video['audio']),(24,5,3,False))
            with Image.open(unpacked/video['poster']) as cover:
                self.assertLess(abs(cover.getpixel((32,32))[0]-96),6)
            with sync_playwright() as api:
                browser=browser_for(api)
                page,errors=workshop_page(browser)
                page.goto((unpacked/'index.html').as_uri())
                page.locator('[href="films.html"]').click()
                page.wait_for_function("document.querySelector('video')?.readyState>=2")
                self.assertEqual(page.locator('#note').inner_text(),item['movie']['note'])
                page.evaluate("""()=>{
                  window.shown=[];
                  function watch(now,f){shown.push(f.mediaTime);video.requestVideoFrameCallback(watch)}
                  video.requestVideoFrameCallback(watch);
                }""")
                page.locator('#cues button').last.click()
                page.wait_for_function("shown.some(t=>Math.abs(t-4/24)<0.00001)&&!video.seeking")
                self.assertTrue(page.locator('#next').is_disabled())
                self.assertLess(page.locator('video').evaluate('v=>v.currentTime'),video['duration'])
                page.locator('#previous').click()
                page.wait_for_function("shown.some(t=>Math.abs(t-3/24)<0.00001)&&!video.seeking")
                page.locator('#bookmark').click()
                page.reload()
                page.wait_for_function("video.readyState>=2&&!video.seeking&&meter.textContent.startsWith('F3 ')")
                time_link(page,'edit',unpacked/video['editor'],3/24)
                self.assertFalse(page.locator('video').evaluate('v=>v.controls'))
                page.locator('#pick').click()
                page.locator('video').click()
                command=page.locator('#command').input_value()
                payload,cli=command.split(' | node ')
                request=json.loads(payload.strip("'"))
                self.assertEqual(request['frame'],[3,24])
                self.assertEqual(request['pixels'],[160,120])
                self.assertIn("'source/studio/cli.mjs' ai 'projects/paper/project.svgrig.json' pick -",cli)
                self.assertLessEqual(max(abs(a-b) for a,b in zip(request['points'][0],[80,60])),1)
                self.assertEqual(page.locator('#marks span').count(),1)
                page.locator('#pickDetail').check()
                query=json.loads(page.locator('#command').input_value().split("'")[1])
                self.assertEqual(query,dict(request,weights=True))
                page.locator('#pickDetail').uncheck()
                self.assertTrue(page.locator('video').evaluate('v=>v.paused'))
                page.locator('#position').press('Home')
                page.wait_for_function("!video.seeking&&meter.textContent.startsWith('F0 ')")
                page.locator('#position').press('ArrowRight')
                page.wait_for_function("!video.seeking&&meter.textContent.startsWith('F1 ')")
                request['frame'][0]=1
                self.assertEqual(json.loads(page.locator('#command').input_value().split("'")[1]),request)
                page.locator('#undoPoint').click()
                self.assertEqual(page.locator('#command').input_value(),'')
                self.assertTrue(page.locator('#copy').is_disabled())
                page.locator('#play').click()
                page.wait_for_function("video.ended&&meter.textContent.startsWith('F4 ')")
                self.assertTrue(page.locator('#sample').is_hidden())
                self.assertTrue(page.locator('#sound').is_hidden())
                with page.expect_download() as dl:page.locator('#project').click()
                self.assertEqual(dl.value.path().read_bytes(),project.read_bytes())
                self.assertFalse(errors)
                browser.close()

    def test_reject_before_publish(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory).resolve()
            item,project=sample(root)
            folder=root/'projects/paper'
            folder.mkdir(parents=True)
            project.replace(folder/'project.svgrig.json')
            (root/'source/studio').mkdir(parents=True)
            for page in (root/'index.html',root/'source/studio/cli.mjs',folder/'editor.html',folder/'release.html'):
                page.touch()
            packaged=[dict(id='paper',title='折片',source='自制',license='测试')]
            for spec,reason in [({'cover':3},'超出影片'),({'fps':25},'F1'),({'fps':30},'工程需要')]:
                with self.subTest(spec=spec),self.assertRaisesRegex(ValueError,reason):
                    src=dict(movie={**item['movie'],**spec})
                    package_films(root,root,'纸上',[src],packaged)
                self.assertFalse((root/'films.html').exists())


if __name__=='__main__':unittest.main()
