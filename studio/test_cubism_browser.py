"""在离线面板分别编辑合并到同一眼睑的两条曲线。"""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from observe import HERE,browser_for,open_page,pack,sync_playwright


class CubismPanel(unittest.TestCase):
    def test_channel_mix(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(tmp)
            source=folder/'face.json'
            src="""import {fox} from './example-fox.mjs';console.log(JSON.stringify(fox()));"""
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
            motion=folder/'expression.motion3.json'
            data={'Version':3,'Meta':{'Duration':2,'FadeInTime':0,'FadeOutTime':0},'Curves':[
              {'Target':'Parameter','Id':'ParamEyeLOpen','Segments':[0,1,0,2,0]},
              {'Target':'Parameter','Id':'ParamEyeROpen','Segments':[0,0,0,2,1]},
              {'Target':'Parameter','Id':'ParamAngleX','Segments':[0,-30,0,2,30]}]}
            motion.write_text(json.dumps(data),encoding='utf8')
            pack(source,folder/'editor.html','editor')
            p=open_page(browser,folder/'editor.html',(1370,960),False)
            p.set_default_timeout(8500)
            p.get_by_text('外部格式交换',exact=True).click()
            p.get_by_label('交换格式').select_option('cubism-motion3')
            p.get_by_label('外部 JSON 文件').set_input_files(motion)
            p.get_by_label('外部格式映射选项').fill('{"id":"live","layer":"look"}')
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function("studio.snapshot().animation.clips?.some(c=>c.id==='live')")
            p.get_by_text('时间轴与关键帧',exact=True).click()
            p.locator('[data-m="owner"]').select_option('live')
            p.locator('[data-m="track"]').select_option('blink')
            p.get_by_label('独立淡入 s').fill('0.35')
            p.get_by_role('button',name='切换编辑 ParamEyeROpen').click()
            p.get_by_role('button',name='切换编辑 ParamEyeLOpen').wait_for()
            p.locator('[data-m="time"]').fill('1')
            p.locator('[data-m="value"]').fill('0.8')
            p.locator('[data-m="curve"]').select_option('linear')
            p.locator('[data-m="writeKey"]').click()
            p.wait_for_function("studio.snapshot().animation.clips.find(c=>c.id==='live').tracks.blink.length===3")
            with p.expect_download() as download:
                p.get_by_role('button',name='导出外部 JSON').click()
            self.assertTrue(download.value.suggested_filename.endswith('.motion3.json'))
            out=json.loads(download.value.path().read_bytes())
            by_id={r['Id']:r for r in out['Curves']}
            self.assertEqual(by_id['ParamEyeLOpen']['Segments'],data['Curves'][0]['Segments'])
            self.assertEqual(by_id['ParamEyeLOpen']['FadeInTime'],.35)
            self.assertNotIn('FadeInTime',by_id['ParamEyeROpen'])
            self.assertAlmostEqual(by_id['ParamEyeROpen']['Segments'][4],.2)
            self.assertEqual(by_id['ParamAngleX']['Segments'],[0,-30,0,2,30])
            p.locator('#undo').click()
            self.assertEqual(p.evaluate("studio.snapshot().animation.clips.find(c=>c.id==='live').tracks.blink.length"),2)


    def test_independent_effects(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(tmp)
            source=folder/'eyes.json'
            src="""import {blankProject} from './project-settings.mjs';
            const m=blankProject('eyes',240,240);
            m.animation.duration=2;m.animation.loop=false;
            for(const k of ['blinkL','blinkR','open']){
              m.rig.parameters[k]={min:0,max:1,default:0};m.pose[k]=.1;
            }
            console.log(JSON.stringify(m));"""
            source.write_bytes(subprocess.check_output(['node','--input-type=module','-e',src],cwd=HERE))
            motion=folder/'eyes.motion3.json'
            data={'Version':3,'Meta':{'Duration':2,'FadeInTime':0,'FadeOutTime':0},'Curves':[
                {'Target':'Model','Id':'EyeBlink','Segments':[0,.84,1,.2,.15,.55,.62,.8,.4,0,2,.7]},
                {'Target':'Model','Id':'LipSync','Segments':[0,.05,0,.8,.35,0,2,.1]},
                {'Target':'Parameter','Id':'ParamEyeLOpen','Segments':[0,.4,0,.8,.7,0,2,.2]},
                {'Target':'Parameter','Id':'ParamMouthOpenY','Segments':[0,.15,0,2,.5]}]}
            motion.write_text(json.dumps(data),encoding='utf8')
            pack(source,folder/'editor.html','editor')

            def load(path):
                page=open_page(browser,folder/'editor.html',(1370,960),False)
                page.set_default_timeout(8500)
                page.get_by_text('外部格式交换',exact=True).click()
                page.get_by_label('交换格式').select_option('cubism-motion3')
                page.get_by_label('外部 JSON 文件').set_input_files(path)
                page.get_by_label('外部格式映射选项').fill('{"id":"piece","layer":"main"}')
                page.get_by_role('button',name='导入到工程').click()
                page.wait_for_function("studio.snapshot().animation.clips?.some(c=>c.id==='piece')")
                return page

            p=load(motion)
            p.get_by_text('时间轴与关键帧',exact=True).click()
            p.locator('[data-m="owner"]').select_option('piece')
            p.locator('[data-m="track"]').select_option('blinkR')
            p.locator('[data-m="time"]').fill('0.75')
            p.locator('[data-m="value"]').fill('0.92')
            p.locator('[data-m="curve"]').select_option('linear')
            p.locator('[data-m="writeKey"]').click()
            p.wait_for_function("studio.snapshot().animation.clips[0].tracks.blinkR.length===4")
            with p.expect_download() as download:
                p.get_by_role('button',name='导出外部 JSON').click()
            out=folder/'split.motion3.json'
            download.value.save_as(out)
            rows=json.loads(out.read_bytes())['Curves']
            self.assertEqual([r['Id'] for r in rows if r['Target']=='Model'],['LipSync'])
            p.get_by_label('交换格式').select_option('cubism-exp3')
            p.get_by_label('外部格式映射选项').fill('{"id":"piece","time":0.35}')
            with p.expect_download() as download:
                p.get_by_role('button',name='导出外部 JSON').click()
            params={r['Id']:r['Value'] for r in json.loads(download.value.path().read_bytes())['Parameters']}
            sample="Array.from({length:241},(_,i)=>studio.seek(i/120).pose)"
            before=p.evaluate(sample)
            self.assertAlmostEqual(params['ParamEyeLOpen'],1-before[42]['blinkL'])
            self.assertAlmostEqual(params['ParamMouthOpenY'],before[42]['open'])
            p.close()
            after=load(out).evaluate(sample)
            self.assertLess(max(abs(a[k]-b[k]) for a,b in zip(before,after) for k in a),1e-5)

    def test_directory_and_package(self):
        from zipfile import ZipFile
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            root=Path(tmp)
            model=root/'input.json'
            code="""import {fox} from './example-fox.mjs';const m=fox();m.animation.clips=[];m.animation.layers=[];m.history={cursor:0,entries:[]};console.log(JSON.stringify(m));"""
            model.write_bytes(subprocess.check_output(['node','--input-type=module','-e',code],cwd=HERE))
            directory=root/'model'
            (directory/'动作').mkdir(parents=True)
            def save(name,data):
                path=directory/name
                path.write_text(json.dumps(data),encoding='utf8')
                return path
            manifest=save('idol.model3.json',{'Version':3,'FileReferences':{
                'Moc':'未提供.moc3','Textures':['tex.png'],'DisplayInfo':'idol.cdi3.json','Pose':'arm.pose3.json',
                'Motions':{'Idle':[{'File':'动作/look.motion3.json','FadeInTime':.15},{'File':'missing.json'}]},
                'Expressions':[{'Name':'微笑','File':'smile.exp3.json'}]}})
            save('idol.cdi3.json',{'Version':3,'Parameters':[{'Id':'ParamAngleX','Name':'左右','GroupId':'faceGroup'}],
               'ParameterGroups':[{'Id':'faceGroup','GroupId':'','Name':'头部控制'}],'Parts':[]})
            switching={'Version':3,'Type':'Live2D Pose','FadeInTime':.2,'Groups':[[
                {'Id':'Palm','Link':['Sleeve']},{'Id':'Fist','Link':[]}]]}
            save('arm.pose3.json',switching)
            save('动作/look.motion3.json',{'Version':3,'Meta':{'Duration':1},'Curves':[
                {'Target':'PartOpacity','Id':'Palm','Segments':[0,1,2,.3,0]},
                {'Target':'PartOpacity','Id':'Fist','Segments':[0,0,2,.3,1]},
                {'Target':'Parameter','Id':'ParamAngleX','Segments':[0,-30,0,1,30]}]})
            save('smile.exp3.json',{'Type':'Live2D Expression','Parameters':[{'Id':'ParamMouthForm','Value':.5,'Blend':'Add'}]})
            pack(model,root/'edit.html','editor')
            p=open_page(browser,root/'edit.html',(1430,940),False)
            p.set_default_timeout(9000)
            p.get_by_text('外部格式交换',exact=True).click()
            p.get_by_label('交换格式').select_option('cubism-model3')
            p.get_by_label('Cubism 清单目录',exact=True).set_input_files(directory)
            p.get_by_role('button',name='检查可转换内容').click()
            p.wait_for_function("document.body.innerText.includes('missing.json')")
            self.assertEqual(p.evaluate("studio.snapshot().animation.clips.length"),0)
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function("studio.snapshot().animation.clips.length===2")
            self.assertEqual(p.evaluate("studio.snapshot().rig.parameterGroups.at(-1).members"),['yaw'])
            tracks=p.evaluate("studio.snapshot().animation.clips[0].tracks")
            self.assertEqual(tracks['Palm'],tracks['Sleeve'])
            self.assertEqual(tracks['Fist'][-1][:2],[.5,1])
            self.assertEqual(p.evaluate("studio.snapshot().rig.partSwitches[0].fade"),.2)
            with p.expect_download() as download:
                p.get_by_role('button',name='导出动作、表情与参数包').click()
            package=root/'assets.zip'
            download.value.save_as(package)
            with ZipFile(package) as archive:
                self.assertEqual(len(json.loads(archive.read('report.json'))['clips']),2)
                self.assertFalse(any(n.endswith('.moc3') for n in archive.namelist()))
                self.assertEqual(json.loads(archive.read('parts.pose3.json')),switching)
            p.locator('#undo').click()
            p.wait_for_function("studio.snapshot().animation.clips.length===0")
            p.get_by_label('Cubism 迁移 ZIP',exact=True).set_input_files(package)
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function("studio.snapshot().animation.clips.length===2")
            self.assertEqual(p.evaluate("studio.snapshot().animation.clips[0].mix.fadeIn"),.15)
            self.assertEqual(p.evaluate("studio.snapshot().animation.clips[0].tracks"),tracks)
            for source in (manifest,package):
                dest=root/(source.name+'.svgrig.json')
                subprocess.run(['node',HERE/'interop-cli.mjs','import','cubism-model3',model,source,dest],
                               check=True,stdout=subprocess.DEVNULL)
                clips=json.loads(dest.read_text(encoding='utf8'))['animation']['clips']
                self.assertEqual(len(clips),2)
                self.assertEqual(clips[0]['tracks'],tracks)
            restored=root/'saved.pose3.json'
            subprocess.run(['node',HERE/'interop-cli.mjs','export','cubism-pose3',dest,restored],
                           check=True,stdout=subprocess.DEVNULL)
            self.assertEqual(json.loads(restored.read_text(encoding='utf8')),switching)


if __name__=='__main__':
    unittest.main()
