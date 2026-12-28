"""Drag the same painted keys a director sees. Use independent frame and transform expectations."""
import json
from playwright.sync_api import expect
from test_scene_browser import SceneBrowserFixture,choose
from test_scene_recovery import hash_frame
from rig_browser import snapshot


class SceneKeys(SceneBrowserFixture):
    def setUp(self):
        super().setUp()
        p=self.page
        p.context.set_offline(True)
        film=json.loads((self.folder/'film.json').read_bytes())
        film['title']='交叠与偏移键'
        first,next_shot=film['shots']
        first['camera'].append([20,{**first['camera'][0][1],'x':180},'step'])
        next_shot['transition']=dict(kind='dissolve',frames=6)
        next_shot['camera'].append([2,{**next_shot['camera'][0][1],'x':250},'inverseStep'])
        actor=next_shot['actors'][0]
        actor['start']=4;actor['end']=18
        actor['keys'].append([3,{**actor['keys'][0][1],'x':310},[.4,-.4,.6,1.3]])
        path=self.folder/'keys.scene.json'
        path.write_text(json.dumps(film),'utf8')
        choose(p,'#open',path)
        expect(p.locator('#title')).to_have_text(film['title'])
        self.base=self.data()

    def data(self):
        return self.page.evaluate('sceneDesk.snapshot()')

    def point(self,frame,y):
        p=self.page
        a,b=map(int,p.inner_text('#viewTime').split('–'))
        box=p.locator('#timeline').bounding_box()
        return box['x']+box['width']*(frame-a+.5)/(b-a+1),box['y']+y

    def drag(self,source,target,y=96,copy=False,cancel=False):
        p=self.page
        if copy:p.keyboard.down('Alt')
        p.mouse.move(*self.point(source,y));p.mouse.down()
        p.mouse.move(*self.point(target,y),steps=4)
        expect(p.locator('#keyGuide')).to_contain_text(str(target)+' f')
        if cancel:p.keyboard.press('Escape')
        p.mouse.up()
        if copy:p.keyboard.up('Alt')
        expect(p.locator('#keyGuide')).to_be_hidden()

    def test_actor_local_time_and_curve(self):
        p=self.page
        p.evaluate('sceneDesk.seek(25)')
        p.click('#oneShot');p.click('#fitRange')
        self.drag(25,33,copy=True)
        keys=self.data()['shots'][1]['actors'][0]['keys']
        self.assertEqual([k[0] for k in keys],[0,3,11])
        self.assertEqual(keys[1][1:],keys[2][1:])
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'),33)
        p.click('#undo');self.assertEqual(self.data(),self.base)
        p.click('#redo')
        self.drag(33,27)
        saved=self.data()
        updated=saved['shots'][1]['actors'][0]['keys']
        self.assertEqual([k[0] for k in updated],[0,3,5])
        self.assertEqual(updated[2][1:],keys[1][1:])
        self.assertEqual(saved['shots'][0],self.base['shots'][0])
        image=hash_frame(p,27)
        snapshot(p,'retime')
        with p.expect_download() as dl:p.click('#save')
        choose(p,'#open',dl.value.path())
        expect(p.locator('#viewTime')).to_have_text('0–41')
        self.assertEqual(self.data(),saved)
        self.assertEqual(hash_frame(p,27),image)

    def test_topmost_in_overlap(self):
        p=self.page
        p.evaluate('sceneDesk.seek(20)')
        p.mouse.click(*self.point(20,69))
        self.assertEqual(p.input_value('#x'),'250')
        self.drag(20,23,69)
        result=self.data()
        self.assertEqual(result['shots'][1]['camera'][1][0],5)
        self.assertEqual(result['shots'][1]['camera'][1][2],'inverseStep')
        self.assertEqual(result['shots'][0]['camera'],self.base['shots'][0]['camera'])
        p.click('#undo');p.evaluate('sceneDesk.seek(20)');p.click('#otherShot')
        self.drag(20,14,69)
        result=self.data()
        self.assertEqual(result['shots'][0]['camera'][1][0],14)
        self.assertEqual(result['shots'][1],self.base['shots'][1])

    def test_cancel_collision_and_stale(self):
        p=self.page
        self.drag(25,28,cancel=True)
        self.drag(25,22)
        expect(p.locator('#notice')).to_contain_text('已有键')
        self.drag(25,36,copy=True)
        expect(p.locator('#notice')).to_contain_text('超出')
        p.mouse.move(*self.point(25,96));p.mouse.down()
        p.mouse.move(*self.point(28,96));p.evaluate('sceneDesk.seek(12)');p.mouse.up()
        expect(p.locator('#notice')).to_contain_text('已取消')
        expect(p.locator('#undo')).to_be_disabled()
        self.assertEqual(self.data(),self.base)

    def test_curves_and_numeric_placement(self):
        p=self.page
        p.mouse.click(*self.point(0,69))
        p.select_option('#curve','custom')
        handle=p.locator('#sceneCurve circle').first
        handle.scroll_into_view_if_needed()
        box=handle.bounding_box();x,y=box['x']+box['width']/2,box['y']+box['height']/2
        p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+14,y-20,steps=6);p.mouse.up()
        self.assertGreater(float(p.input_value('#handle1')),.1)
        self.assertEqual(self.data(),self.base)
        p.fill('#handle2','1.01');p.click('#putKey')
        expect(p.locator('#notice')).to_contain_text('时间手柄')
        self.assertEqual(self.data(),self.base)
        expect(p.locator('#undo')).to_be_disabled()
        for i,v in enumerate([.25,1.5,.75,1.5]):p.fill('#handle'+str(i),str(v))
        snapshot(p,'camera-over')
        p.click('#putKey')
        self.assertEqual(self.data()['shots'][0]['camera'][0][2],[.25,1.5,.75,1.5])
        p.evaluate('sceneDesk.seek(10)')
        # Symmetric time handles yield t=.5. Independent cubic progress is 1.25.
        self.assertAlmostEqual(p.evaluate('sceneDesk.observe().camera.x'),240+(180-240)*1.25,places=5)
        p.evaluate('sceneDesk.seek(20)')
        self.assertEqual(p.input_value('#curve'),'inverseStep')
        p.fill('#x','258');p.click('#putKey')
        self.assertEqual(self.data()['shots'][1]['camera'][1][2],'inverseStep')
        p.evaluate('sceneDesk.seek(25)');p.click('[data-tab=actor]')
        p.fill('#destination','34');p.click('#copyKey')
        self.assertEqual(self.data()['shots'][1]['actors'][0]['keys'][-1][0],12)
        p.fill('#destination','32');p.click('#moveKey')
        moved=self.data()['shots'][1]['actors'][0]['keys'][-1]
        self.assertEqual(moved[0],10)
        self.assertEqual(moved[2],[.4,-.4,.6,1.3])
        p.click('#undo')
        self.assertEqual(self.data()['shots'][1]['actors'][0]['keys'][-1][0],12)
