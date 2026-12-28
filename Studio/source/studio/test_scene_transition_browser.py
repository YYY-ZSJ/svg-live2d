"""核对前后幕镜头的可编辑性、透明溶解和两侧划入的真实浏览器像素。"""
import io
import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageChops
from observe import browser_for, sync_playwright
from test_scene_browser import make_scene, choose, download


def pixels(page, frame):
    return page.evaluate("""async n=>{
      const image=await createImageBitmap(await sceneDesk.png(n));
      const canvas=document.createElement('canvas');
      canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);image.close();
      return [0,239,240,479].map(x=>Array.from(ctx.getImageData(x,100,1,1).data));
    }""",frame)


class TransitionTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder=Path(tmp.name)
        make_scene(self.folder)
        api=sync_playwright().start()
        self.addCleanup(api.stop)
        browser=browser_for(api)
        self.addCleanup(browser.close)
        self.p=p=browser.new_page(viewport={'width':1320,'height':800})
        p.context.set_offline(True)
        p.set_default_timeout(5500)
        self.errors=[]
        p.on('pageerror',lambda e:self.errors.append(str(e)[:120]))
        p.goto((self.folder/'index.html').as_uri())
        p.locator('#shots button').nth(1).wait_for()

    def tearDown(self):
        self.assertEqual(self.errors,[])

    def transition(self,kind,frames=9):
        p=self.p
        p.locator('#shots button').nth(1).click()
        if not p.locator('#join').evaluate('n=>n.open'):
            p.click('#join summary')
        p.select_option('#transition',kind)
        if kind!='cut':
            p.fill('#overlap',str(frames))
        p.click('#joinApply')

    def test_overlap_edit(self):
        p=self.p
        self.transition('dissolve',24)
        self.assertEqual(p.evaluate('sceneDesk.info().frames'),48)
        self.transition('dissolve')
        self.assertEqual(p.evaluate('sceneDesk.info().frames'),39)
        p.evaluate('sceneDesk.seek(19)')
        self.assertEqual(p.locator('#stage>div').count(),2)
        self.assertEqual(p.evaluate('sceneDesk.observe().index'),1)
        p.click('#otherShot')
        self.assertEqual(p.evaluate('sceneDesk.observe().index'),0)
        p.click('[data-tab=camera]')
        p.fill('#scale','1.35')
        p.click('#putKey')
        self.assertEqual(p.evaluate('sceneDesk.observe().camera.scale'),1.35)
        p.click('#otherShot')
        self.assertEqual(p.evaluate('sceneDesk.observe().camera.scale'),1.1)
        self.assertEqual(p.evaluate('sceneDesk.snapshot().shots[0].camera[1][0]'),19)
        p.evaluate('sceneDesk.seek(24)')
        self.assertEqual(p.locator('#stage>div').count(),1)
        save=self.folder/'saved.scene.json'
        download(p,'#save',save)
        self.transition('cut')
        self.assertEqual(p.evaluate('sceneDesk.info().frames'),48)
        choose(p,'#open',save)
        p.locator('#duration').filter(has_text='39 帧').wait_for()
        self.assertEqual(p.evaluate('sceneDesk.snapshot().shots[1].transition'),dict(kind='dissolve',frames=9))

    def colors(self,opacity):
        data=json.loads((self.folder/'film.json').read_bytes())
        data['groups']=[]
        data['title']='分色 '+str(opacity[0])
        for i,shot in enumerate(data['shots']):
            key='layer'+str(i)
            data['groups'].append(dict(id=key,name=key,color=('#ff0000','#0000ff')[i],layers=[]))
            shot.update(actors=[],background=key)
            shot['camera'][0][1]['opacity']=opacity[i]
        file=self.folder/'color.json'
        file.write_text(json.dumps(data),encoding='utf8')
        choose(self.p,'#open',file)
        self.p.locator('#title').filter(has_text=data['title']).wait_for()

    def test_layers_dont_bleed_at_scaled_boundary(self):
        p=self.p
        data=json.loads((self.folder/'film.json').read_bytes())
        data['title']='多层背景'
        for shot in data['shots']:
            shot.update(actors=[],camera=data['shots'][0]['camera'])
        file=self.folder/'mountains.json'
        file.write_text(json.dumps(data),encoding='utf8')
        choose(p,'#open',file)
        p.locator('#title').filter(has_text='多层背景').wait_for()
        self.transition('wipe-right',8)
        p.set_viewport_size({'width':1366,'height':768})

        def sample(n):
            p.evaluate('i=>sceneDesk.seek(i)',n)
            p.evaluate('Promise.all(Array.from(document.querySelectorAll("#stage img"), img=>img.decode()))')
            return Image.open(io.BytesIO(p.locator('#frame').screenshot())).convert('RGB')

        still=sample(0)
        for frame in range(16,24):
            diff=ImageChops.difference(still,sample(frame))
            core=diff.crop((2,2,diff.width-2,diff.height-2))
            self.assertLessEqual(max(hi for lo,hi in core.getextrema()),3,frame)

    def test_color_and_alpha(self):
        p=self.p
        self.colors([1,1])
        self.transition('dissolve')
        p.evaluate('sceneDesk.seek(19)')
        img=Image.open(io.BytesIO(p.locator('#frame').screenshot()))
        preview=img.getpixel((img.width//2,img.height//2))
        for pixel in [preview,*pixels(p,19)]:
            self.assertLessEqual(max(abs(a-b) for a,b in zip(pixel,[128,0,128,255])),2,pixel)
        red,blue=[255,0,0,255],[0,0,255,255]
        self.transition('wipe-left')
        self.assertEqual(pixels(p,19),[red,red,blue,blue])
        for width in (1366,1280,1480):
            p.set_viewport_size({'width':width,'height':768})
            p.evaluate('sceneDesk.seek(19)')
            img=Image.open(io.BytesIO(p.locator('#frame').screenshot())).convert('RGB')
            line=[img.getpixel((x,img.height//2)) for x in range(2,img.width-2)]
            self.assertEqual([line[0],line[-1]], [tuple(red[:3]),tuple(blue[:3])])
            self.assertGreaterEqual(min(r+b for r,g,b in line),252,(width,img.width,line[len(line)//2-1:len(line)//2+2]))
            self.assertLessEqual(max(g for r,g,b in line),2)
        self.transition('wipe-right')
        self.assertEqual(pixels(p,19),[blue,blue,red,red])
        self.colors([.4,.8])
        self.transition('dissolve')
        for pixel in pixels(p,19):
            self.assertLessEqual(max(abs(a-b) for a,b in zip(pixel,[85,0,170,153])),2,pixel)
