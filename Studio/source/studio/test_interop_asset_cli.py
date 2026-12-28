"""Exercise the same bounded file interface exposed to command-line agents."""
import base64
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from test_interop_atlas_sequence import indexed_atlas
from test_interop_atlas_alpha import texture_pages

HERE=Path(__file__).resolve().parent


class AssetCli(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.calls=[]
        script="""import {blankProject} from './project-settings.mjs';
        import {sequenceFixture} from './test_interop_sequence_fixture.mjs';
        import {linkedFixture} from './test_interop_mesh_fixture.mjs';
        const m=blankProject('CLI',180,140);
        for(const id of ['blinkL','blinkR','open','breath']){
          m.rig.parameters[id]={min:0,max:1,default:0};m.pose[id]=.1;
        }
        m.animation.duration=2;m.animation.loop=false;
        console.log(JSON.stringify([m,sequenceFixture().data,linkedFixture().data]))"""
        self.model,self.spine,self.links=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE))
        self.save('in.json',self.model)

    def save(self,name,obj):
        (self.root/name).write_text(json.dumps(obj,separators=(',',':')),encoding='utf8')

    def asset(self,*args,fail=False,stdin=None):
        cmd=['node',str(HERE/'cli.mjs'),'asset',*args]
        done=subprocess.run(cmd,cwd=self.root,input=stdin,capture_output=True,timeout=60)
        output=done.stderr if fail else done.stdout
        self.assertEqual(done.returncode,1 if fail else 0,(done.stdout+done.stderr)[:480])
        self.assertLess(len(output),4096)
        self.calls.append((args,len(subprocess.list2cmdline(cmd).encode()),len(output)))
        return json.loads(output)

    def test_sequence(self):
        self.save('stack.json',self.spine)
        indexed_atlas(self.root)
        self.assertEqual(self.asset('stack.json')['sequences'],1)
        page=self.asset('stack.atlas','sequences','spark','2')
        self.assertEqual((page['matched'],page['next']),(4,2))
        self.assertEqual(self.asset('stack.atlas','sequences','spark','2','2')['rows'][1]['index'],4)
        self.save('opt.json',{'origin':[50,70],'animation':'loop'})
        plan=self.asset('plan','in.json','stack.json','opt.json')
        self.assertEqual((plan['ready'],plan['textures'],plan['sequenceFrames']),(True,5,4))
        out=self.asset('import','in.json','stack.json','pose.json','opt.json')
        self.assertEqual(out['verified'],'studio')
        model=json.loads((self.root/'pose.json').read_bytes())
        self.assertEqual(len(model['rig']['meshLinks']),3)
        for n in range(2,6):
            image=base64.b64decode(model['resources'][f'spine.spark0{n}.png']['data'])
            with Image.open(io.BytesIO(image)) as pix:
                self.assertEqual(pix.convert('RGBA').getpixel((9,4)),(40*n,150-n,110,255))
        self.assertTrue(self.asset('pose.json','sequences','sleeve')['matched'])
        preview=self.asset('plan-export','pose.json','spine','sequences','loop')
        self.assertTrue(preview['ready'])
        copied=self.asset('export','pose.json','auto','new.spine.json')
        self.assertEqual(copied['verified'],'spine-4.2')
        again=self.asset('new.spine.json','sequences','loop')
        self.assertTrue(again['matched'])
        self.assertEqual(again['rows'],preview['rows'])
        self.assertEqual(copied['bytes'],preview['bytes'])
        self.assertEqual(json.loads((self.root/'in.json').read_bytes()),self.model)

    def test_atlas_pixels(self):
        self.save('sleeves.json',self.links)
        for pma in [False,True]:
            _,expected=texture_pages(self.root,pma)
            out='restored-'+str(pma)+'.json'
            self.asset('import','in.json','sleeves.json',out)
            model=json.loads((self.root/out).read_bytes())
            for name,expected_pixels in expected.items():
                image=base64.b64decode(model['resources'][f'spine.{name}.png']['data'])
                with Image.open(io.BytesIO(image)) as pix:
                    self.assertTrue(pix.convert('RGBA').tobytes()==expected_pixels.tobytes(),name)

    def test_mapping(self):
        voice='Voice'
        segments=[0,.1]
        for i in range(1,2001):
            segments.extend([0,i/1000,(i%10)/10])
        curves=[{'Target':'Parameter','Id':voice,'Segments':segments},
                {'Target':'Parameter','Id':'Bad','Segments':[0,.2]}]
        self.save('take.json',{'Version':3,'Meta':{'Duration':2,'FadeInTime':0,'FadeOutTime':0},'Curves':curves})
        self.save('map.json',{'id':'mouth','map':{voice:'breath','Bad':'breath'}})
        params=self.asset('take.json','params',voice)
        self.assertEqual(params['rows'][0]['values'],len(segments))
        self.assertEqual(self.asset('plan','in.json','take.json','map.json','issues','Bad')['matched'],1)
        self.save('map.json',{'id':'mouth','map':{voice:'breath','Bad':'open'}})
        result=self.asset('plan','in.json','take.json','map.json','params',voice)
        self.assertEqual(result['rows'][0]['target'],'breath')
        self.assertEqual(self.asset('import','in.json','take.json','edit.json','map.json')['issues'],0)
        self.assertEqual(self.asset('export','edit.json','auto','out.motion3.json')['verified'],'cubism-motion3')
        self.assertEqual(json.loads((self.root/'out.motion3.json').read_bytes())['Curves'],curves)
        self.asset('export','edit.json','auto','out.zip')
        self.assertEqual(self.asset('import','in.json','out.zip','again.json')['issues'],0)
        again=json.loads((self.root/'again.json').read_bytes())
        self.assertEqual(again['animation']['clips'][0]['tracks']['breath'][-1],[2,0])

    def test_export_plan(self):
        curves=[{'Target':'Parameter','Id':'Breath','Segments':[0,.1,0,1,.5,0,2,0]}]
        self.save('breath.json',{'Version':3,'Meta':{'Duration':2},'Curves':curves})
        opt='{"id":"take","map":{"Breath":"breath"}}'
        self.asset('import','in.json','breath.json','take.json','--stdin',stdin=opt.encode())
        before={item:item.read_bytes() for item in self.root.iterdir()}
        plan=self.asset('plan-export','take.json','exp3','{"id":"take","time":1}','params','Breath')
        self.assertTrue(plan['ready'])
        self.assertEqual(plan['rows'][0]['value'],.5)
        loss=self.asset('plan-export','take.json','exp3','issues','Breath')
        self.assertIn('时间点',loss['rows'][0]['issue'])
        packed=self.asset('plan-export','take.json','zip','{"ids":["take"]}','clips')
        self.assertEqual((packed['format'],packed['matched']),('cubism-assets',1))
        self.assertEqual({item:item.read_bytes() for item in self.root.iterdir()},before)
        saved=self.asset('export','take.json','exp3','still.exp3.json','--stdin',stdin=b'{"id":"take","time":1}')
        self.assertEqual((saved['bytes'],saved['verified']),(plan['bytes'],'cubism-exp3'))
        self.assertEqual(self.asset('still.exp3.json','params','Breath')['rows'],plan['rows'])
        self.assertEqual(self.asset('export','take.json','auto','move.zip')['bytes'],packed['bytes'])
        self.assertEqual(self.asset('move.zip','clips')['rows'],packed['rows'])

    def test_export_main(self):
        source=str(HERE/'examples'/'crystal.svgrig.json')
        main='{"main":true,"requireClean":true}'
        metadata=self.asset(source)
        self.assertEqual((metadata['mainTracks'],metadata['clips']),(4,0))
        self.assertEqual(self.asset(source,'params','blink')['rows'][0]['keys'],9)
        plan=self.asset('plan-export',source,'motion3',main,'params','blink')
        self.assertEqual((plan['ready'],plan['issues'],plan['matched']),(True,0,1))
        saved=self.asset('export',source,'motion3','main.motion3.json',main)
        self.assertEqual(saved['bytes'],plan['bytes'])
        self.assertEqual(self.asset('main.motion3.json','params','blink')['rows'],plan['rows'])
        conflict=self.asset('plan-export',source,'motion3','{"main":true,"id":"look"}')
        self.assertFalse(conflict['ready'])
        self.assertEqual(conflict['at'],'asset.options.id')
        self.assertIn('main',conflict['hint'])
        rejected=self.asset('export',source,'zip','empty.zip',main,fail=True)
        self.assertEqual(rejected['at'],'asset.options.main')
        self.assertFalse((self.root/'empty.zip').exists())

    def test_spine_mixed_deform(self):
        script="""import {importedMesh} from './test_interop_mesh_fixture.mjs';
        const {model,session}=importedMesh();
        model.animation.duration=3;
        session.dispatch({op:'motion-layer',clip:'SpineClip.ripple',loop:true,id:'repeat'});
        console.log(JSON.stringify(model));"""
        original=subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE)
        (self.root/'cycle.json').write_bytes(original)
        base=['plan-export','cycle.json','spine']
        strict=self.asset(*base,'{"bake":{"deforms":["gold"]}}','issues')
        self.assertFalse(strict['ready'])
        self.assertIn('回读误差',strict['rows'][0]['issue'])
        options={'animation':'take','bake':{'deforms':['gold'],'snapSteps':True}}
        blocked=json.dumps({**options,'requireClean':True})
        quantized=self.asset(*base,blocked,'issues','单精度')
        self.assertEqual((quantized['ready'],quantized['matched']),(False,1))
        failed=self.asset('export','cycle.json','auto','bad.spine.json',blocked,fail=True)
        self.assertEqual(failed['at'],'asset.options.requireClean')
        self.assertFalse((self.root/'bad.spine.json').exists())
        data=json.dumps(options).encode('utf8')
        preview=self.asset(*base,'--stdin',stdin=data)
        saved=self.asset('export','cycle.json','auto','take.spine.json','--stdin',stdin=data)
        self.assertEqual((saved['bake'],saved['bytes']),(preview['bake'],preview['bytes']))
        self.assertGreater(saved['bake']['rawMaxError'],2)
        self.assertLess(saved['bake']['maxError'],.001)
        self.assertEqual(self.asset('take.spine.json','clips','take')['matched'],1)
        missing={**options,'regions':{'blue':{'type':'region','width':80,'height':40}}}
        preview=self.asset(*base,json.dumps(missing))
        self.assertFalse(preview['ready'])
        self.assertIn('meshBones',preview['hint'])
        self.assertEqual((self.root/'cycle.json').read_bytes(),original)

    def test_export_mixed(self):
        actor=str(HERE/'examples'/'crystal.svgrig.json')
        shot=str(HERE/'examples'/'ai-look.motion3.json')
        settings='{"id":"look","layer":"shot","start":1.4,"map":{"Openness":{"target":"blink","source":[0,1],"invert":true}}}'
        self.asset('import',actor,shot,'edit.json',settings)
        before={f:f.read_bytes() for f in self.root.iterdir()}
        opts=b'{"bake":true,"requireClean":true}'
        plan=self.asset('plan-export','edit.json','motion3','--stdin',stdin=opts)
        self.assertEqual({f:f.read_bytes() for f in self.root.iterdir()},before)
        self.assertTrue(plan['ready'])
        check=plan['bake']
        self.assertGreater(check['firstError'],check['tolerance'])
        self.assertLessEqual(check['maxError'],check['tolerance'])
        saved=self.asset('export','edit.json','auto','full.motion3.json','--stdin',stdin=opts)
        self.assertEqual((saved['bake'],saved['bytes']),(check,plan['bytes']))
        self.assertEqual(self.asset('full.motion3.json','events','look')['rows'][0]['time'],2)
        result=self.asset('import',actor,'full.motion3.json','again.json','{"layer":"replay","requireClean":true}')
        self.assertEqual(result['issues'],0)
        conflict=self.asset('plan-export','edit.json','motion3','{"main":true,"bake":true}')
        self.assertEqual((conflict['ready'],conflict['at']),(False,'asset.options.bake'))
        failed=self.asset('export','edit.json','zip','bad.zip','--stdin',fail=True,stdin=opts)
        self.assertEqual(failed['at'],'asset.options.bake')
        self.assertFalse((self.root/'bad.zip').exists())
        self.assertTrue(all(f.read_bytes()==old for f,old in before.items()))

    def test_mixed_strict_payload(self):
        self.model['animation'].update(tracks={'blinkL':[[0,0],[1,1],[2,0]]},
            events=[{'id':'cue','name':'tap','time':1,'payload':{'note':True}}])
        self.save('in.json',self.model)
        opts='{"bake":true,"requireClean":true}'
        lost=self.asset('plan-export','in.json','motion3',opts,'issues','cue')
        self.assertEqual((lost['ready'],lost['issues'],lost['matched']),(False,1,1))
        err=self.asset('export','in.json','auto','bad.motion3.json',opts,fail=True)
        self.assertEqual(err['at'],'asset.options.requireClean')
        self.assertFalse((self.root/'bad.motion3.json').exists())

    def test_export_issues(self):
        self.model['rig']['pendulums']=[{'id':f'Spring_{i}'} for i in range(500)]
        self.save('springs.json',self.model)
        failed=self.asset('plan-export','springs.json','physics3','issues','Spring_487')
        self.assertFalse(failed['ready'])
        self.assertEqual(failed['matched'],1)
        self.assertIn('Spring_487',failed['rows'][0]['issue'])
        failed=self.asset('plan-export','springs.json','physics3','{"ids":["bad"]}')
        self.assertEqual((failed['ready'],failed['at']),(False,'asset.options.ids'))
        self.assertIn('pendulums',failed['hint'])
        failed=self.asset('export','in.json','zip','bad.zip','{"ids":["typo"]}',fail=True)
        self.assertEqual(failed['at'],'asset.options.ids')
        self.assertFalse((self.root/'bad.zip').exists())

    def test_strict_both_directions(self):
        source=HERE/'examples'/'crystal.svgrig.json'
        external=HERE/'examples'/'ai-look.motion3.json'
        strict='{"requireClean":true}'
        partial=self.asset('plan',str(source),str(external),'params','yaw')
        self.assertEqual((partial['matched'],partial['ready'],partial['issues']),(1,True,1))
        blocked=self.asset('plan',str(source),str(external),strict,'issues','not-matched')
        self.assertEqual((blocked['matched'],blocked['ready'],blocked['issues']),(0,False,1))
        fail=self.asset('import',str(source),str(external),'bad.json',strict,fail=True)
        self.assertEqual(fail['at'],'asset.options.requireClean')
        self.assertFalse((self.root/'bad.json').exists())
        opt='{"requireClean":true,"map":{"Openness":{"target":"blink","source":[0,1],"invert":true}}}'
        self.assertEqual(self.asset('import',str(source),str(external),'look.json',opt)['issues'],0)
        loss=self.asset('plan-export','look.json','exp3',strict,'params','Openness')
        self.assertEqual((loss['matched'],loss['ready'],loss['issues']),(1,False,3))
        fail=self.asset('export','look.json','exp3','broken.exp3.json',strict,fail=True)
        self.assertEqual(fail['at'],'asset.options.requireClean')
        self.assertFalse((self.root/'broken.exp3.json').exists())
        saved=self.asset('export','look.json','motion3','look.motion3.json',strict)
        self.assertEqual(saved['issues'],0)
        self.assertEqual(self.asset('plan-export','look.json','motion3','{"requireClean":"false"}',fail=True)['at'],'asset.options')

    def test_migration_inputs(self):
        self.assertFalse(self.asset('help','model3','export')['export'])
        self.assertIn('model3',self.asset('formats','import')['import'])
        self.assertNotIn('model3',self.asset('formats','export')['export'])
        self.assertEqual(self.asset('plan-export','in.json','moc3',fail=True)['at'],'asset.format')
        for bad in [b'[]',b'null',b'{"private_key":"secret",}',b'']:
            err=self.asset('plan-export','in.json','cdi3','--stdin',stdin=bad,fail=True)
            self.assertEqual(err['at'],'asset.options')
            self.assertNotIn('secret',err['error'])
        self.assertEqual(list(self.root.iterdir()),[self.root/'in.json'])

    def test_unmapped(self):
        curves=[{'Id':f'Unknown{i}','Target':'Parameter','Segments':[0,.1]} for i in range(500)]
        self.save('many.json',{'Version':3,'Meta':{'Duration':1},'Curves':curves})
        failed=self.asset('plan','in.json','many.json','issues','Unknown487')
        self.assertFalse(failed['ready'])
        self.assertEqual(failed['matched'],1)
        self.assertIn('Unknown487',failed['rows'][0]['issue'])
        self.assertEqual(self.asset('many.json','params','-','1','499')['rows'][0]['id'],'Unknown499')

    def test_bounds(self):
        self.save('stack.json',self.spine)
        atlas=self.root/'stack.atlas'
        atlas.write_text('../page.png\npiece\nbounds:0,0,1,1\n',encoding='utf8')
        self.assertTrue(self.asset('stack.atlas','issues')['matched'])
        self.asset('import','in.json','stack.json','invalid.json',fail=True)
        self.assertFalse((self.root/'invalid.json').exists())
        atlas.write_text('page.png\npiece\nbounds:0,0,1,1\n',encoding='utf8')
        (self.root/'page.png').write_bytes(b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR'+(16384).to_bytes(4,'big')*2)
        self.assertEqual(self.asset('stack.atlas','issues','超限')['matched'],1)
        self.asset('import','in.json','stack.json','in.json',fail=True)
        self.asset('export','in.json','auto','stack.json',fail=True)
        self.assertEqual(json.loads((self.root/'stack.json').read_bytes()),self.spine)
        self.asset('stack.json','textures','-','10000',fail=True)
        self.assertLess(len(json.dumps(self.asset('--help'),ensure_ascii=False).encode()),1024)
        self.assertEqual(json.loads((self.root/'in.json').read_bytes()),self.model)


if __name__=='__main__':
    unittest.main()
