"""实测在一个工程导出动作，另一个工程试放后导入。"""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from observe import HERE, browser_for, open_page, pack, sync_playwright


class BindingLibrary(unittest.TestCase):
    def test_exchange(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            root=Path(folder)
            cmd="import {migrationFixture} from './test_retopology_fixture.mjs';console.log(JSON.stringify(migrationFixture()))"
            m=json.loads(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=HERE))
            def editor(title):
                f=root/(title+'.json')
                f.write_text(json.dumps(m),encoding='utf-8')
                entry=root/(title+'.html')
                pack(f,entry,'editor')
                p=open_page(browser,entry,(1320,990),False)
                p.set_default_timeout(9000)
                p.get_by_text('跨工程关键形模板',exact=True).click()
                return p
            a=editor('source')
            for what,values in [('关键形',['bulge']),('骨骼',['upper','lower']),('蒙皮',['woven']),('动作',['fold'])]:
                a.get_by_label('保存哪些'+what).select_option(values)
            tpl=root/'bindings.json'
            with a.expect_download() as file:
                a.get_by_text('保存关键形模板',exact=True).click()
            file.value.save_as(tpl)
            data=json.loads(tpl.read_text(encoding='utf-8-sig'))
            self.assertNotIn('source',data)
            self.assertNotIn('history',data)
            self.assertEqual(len(data['selectedBones']),2)
            a.close()
            m['view']=[0,0,400,240]
            m['animation']={'duration':3,'tracks':{}}
            m['rig']={'parameters':{},'surfaces':[],'strands':[],'eyes':[],'occlusion':[]}
            m['pose']={}
            m['history']={'cursor':0,'entries':[]}
            character=next(node for node in m['source']['svg'][2:] if node[1].get('id')=='character')
            sleeve=next(node for node in character[2:] if node[1].get('id')=='sleeve')
            sleeve[1]['id']='other-sleeve'
            b=editor('dest')
            b.get_by_label('模板文件',exact=True).set_input_files(tpl)
            b.get_by_label('部件与参数映射').fill('{"prefix":"back-"}')
            b.get_by_label('模板中的引用').select_option(label='部件 · sleeve')
            b.get_by_label('目标工程对应项').select_option('other-sleeve')
            b.get_by_label('左右镜像绑定与动作').check()
            options=json.loads(b.get_by_label('部件与参数映射').input_value())
            self.assertEqual(options,{'prefix':'back-','mirror':True,'parts':{'sleeve':'other-sleeve'}})
            b.get_by_text('检查并试放',exact=True).click()
            b.get_by_label('试放动作',exact=True).wait_for()
            b.get_by_label('试放进度').fill('0.8')
            read='studio.snapshot()'
            self.assertFalse(b.evaluate(read)['rig'].get('bones'))
            b.get_by_text('导入匹配项',exact=True).click()
            b.wait_for_function('studio.snapshot().rig.bones?.length===2')
            saved=b.evaluate(read)
            self.assertEqual(saved['rig']['skins'][0]['id'],'back-woven')
            self.assertEqual(saved['rig']['skins'][0]['target'],'other-sleeve')
            self.assertEqual(saved['rig']['forms'][0]['id'],'back-bulge')
            self.assertEqual(saved['animation']['clips'][0]['id'],'back-fold')
            self.assertFalse(saved['animation'].get('layers'))
            b.locator('#undo').click()
            self.assertFalse(b.evaluate(read)['rig'].get('bones'))


if __name__=='__main__':
    unittest.main()
