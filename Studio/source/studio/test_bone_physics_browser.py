"""编辑器、播放器与实际骨骼物理帧。"""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from observe import HERE, browser_for, open_page, pack, sync_playwright, screenshot


def model_file(folder):
    cmd="import {cape} from './example-cape.mjs';console.log(JSON.stringify(cape()))"
    f=folder/'cape.svgrig.json'
    f.write_bytes(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=HERE))
    return f


class PhysicsEditor(unittest.TestCase):
    def test_bake_and_edit(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            base=Path(folder)
            source=model_file(base)
            entry=base/'bake.html'
            pack(source,entry,'editor')
            p=open_page(browser,entry,(1420,1080),False)
            p.set_default_timeout(15000)
            def click(title):
                p.get_by_text(title,exact=True).click()
            def bone_x():
                return p.evaluate("()=>{studio.seek(0);return studio.observe().modeling.bones.cloth3[4]}")
            def jump():
                return p.evaluate("""()=>[8.009999,8.01,8.010001,8.019999,8.02].map(t=>{
                    studio.seek(t);return studio.observe().modeling.bones.cloth3[4];
                })""")
            original=bone_x()
            expected=jump()
            click("表情与录音口型")
            click("约束后烘焙与 SDK 录制")
            click("选择全部骨骼")
            p.get_by_label("自动添加覆盖层，使用录制姿态").check()
            protect=p.get_by_label("加密检查帧间运动，保留瞬移和阶跃")
            self.assertTrue(protect.is_checked())
            protect.uncheck()
            click("试放烘焙结果")
            self.assertNotIn("采样",p.get_by_label("烘焙统计").text_content())
            click("取消烘焙预览")
            protect.check()
            click("试放烘焙结果")
            self.assertIn("采样",p.get_by_label("烘焙统计").text_content())
            self.assertIn("301 帧",p.get_by_label("烘焙统计").text_content())
            self.assertEqual(p.evaluate("studio.snapshot().revision"),0)
            click("建立可编辑片段")
            self.assertEqual(p.evaluate("studio.snapshot().animation.clips.at(-1).id"),'capture')
            sampled=jump()
            self.assertLess(max(abs(a-b) for a,b in zip(sampled,expected)),.04)
            self.assertGreater(abs(sampled[0]-sampled[1]),90)
            click("骨、附件与绘序属性帧")
            p.locator('[data-prop=clip]').select_option('capture')
            p.locator('[data-prop=track]').select_option('final-cloth3')
            p.locator('[data-prop=key]').select_option('0')
            p.get_by_label('世界 X',exact=True).fill(str(original+6))
            click("写入属性帧")
            self.assertAlmostEqual(bone_x(),original+6)
            click("切回原驱动")
            self.assertAlmostEqual(bone_x(),original)
            click("使用烘焙层")
            self.assertAlmostEqual(bone_x(),original+6)

    def test_play(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            base=Path(folder)
            source=model_file(base)
            frames={}
            for mode in ['player','editor']:
                entry=base/(mode+'.html')
                pack(source,entry,mode)
                p=open_page(browser,entry,(1000,600) if mode=='player' else (1340,1030),mode=='player')
                p.set_default_timeout(8500)
                for t in [1.68,8.01,0,1.2,3.65,5.5,7.5,10]:
                    values=p.evaluate("t=>{studio.seek(t);return studio.observe().modeling.bones}",t)
                    if mode=='player':
                        frames[t]=values
                        if os.environ.get('STUDIO_PHYSICS_SHOTS'):
                            out=Path(os.environ['STUDIO_PHYSICS_SHOTS'])
                            out.mkdir(exist_ok=True,parents=True)
                            (out/f'cape-{t}.png').write_bytes(screenshot(p))
                    else:
                        self.assertEqual(frames[t],values)
                if mode=='editor':
                    ui=p.locator('details').filter(has=p.get_by_label('建模类别')).first
                    ui.locator('summary').first.click()
                    ui.get_by_label('建模类别').select_option('constraint')
                    ui.get_by_label('建模条目').select_option('drag-cloth3')
                    ui.get_by_text('骨骼物理与惯性',exact=True).click()
                    ui.get_by_label('附加外力方向').select_option('parent')
                    ui.get_by_label('附加推力 X').fill('1600')
                    ui.get_by_text('保存骨骼物理约束',exact=True).click()
                    self.assertEqual(p.evaluate("studio.snapshot().rig.constraints[2].forceX"),1600)
                    new=p.evaluate("()=>{studio.seek(3.65);return studio.observe().modeling.bones}")
                    self.assertNotEqual(new['cloth3'],frames[3.65]['cloth3'])
                    p.locator('#undo').click()
                    self.assertEqual(p.evaluate("()=>{studio.seek(3.65);return studio.observe().modeling.bones}"),frames[3.65])
                    ui.get_by_label('物理求解方式').select_option('steps')
                    ui.get_by_label('刚度',exact=True).fill('320')
                    ui.get_by_label('速度保留率（每 1/60 秒）',exact=True).fill('0.72')
                    ui.get_by_label('物理步率').fill('60')
                    ui.get_by_label('输入速度上限').fill('1200')
                    ui.get_by_text('保存骨骼物理约束',exact=True).click()
                    rule=p.evaluate("studio.snapshot().rig.constraints[2]")
                    self.assertEqual([rule[k] for k in ['solver','stiffness','retention','rate','speedLimit']],
                                     ['steps',320,.72,60,1200])
                    self.assertNotIn('frequency',rule)
                    self.assertNotIn('damping',rule)
                    changed=p.evaluate("()=>{studio.seek(3.65);return studio.observe().modeling.bones}")
                    self.assertNotEqual(changed['cloth3'],frames[3.65]['cloth3'])
                    p.locator('#undo').click()
                    self.assertEqual(p.evaluate("()=>{studio.seek(3.65);return studio.observe().modeling.bones}"),frames[3.65])
                p.close()


if __name__=='__main__':
    unittest.main()
