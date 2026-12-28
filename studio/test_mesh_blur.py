"""同一个原生高斯高光，逐像素比较整层采样和混合绘制。"""
import json
import math
from pathlib import Path
import tempfile
import unittest

from test_export_media import setup, truth_page
from test_native_layer import native_layer
from observe import browser_for, pack, sync_playwright


def sample(folder):
    model=json.loads(setup(folder).read_bytes())
    model['source']['svg'][2:]=[
        ['defs',{},['filter',{'id':'soft','x':'-100%','y':'-120%','width':'300%','height':'340%'},
                    ['feGaussianBlur',{'stdDeviation':'4'}]]],
        ['g',{'id':'cloth'},
            ['path',{'id':'cloth-base','d':'M3 5H94V62H3Z','fill':'navy'}],
            ['g',{'transform':'translate(-5 1) rotate(12 30 22)'},
                ['path',{'id':'glow','d':'M27 24h14v8H27Z','fill':'white','opacity':'.73','filter':'url(#soft)'}]]
        ]
    ]
    model['rig']['skins'][0]['render']='path'
    return model


class LocalBlur(unittest.TestCase):
    def test_glow_outside_ink(self):
        with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(work)
            rows=native_layer(browser,folder,sample(folder),'cloth','glow',[(96,72),(192,144)],[.25,.5])
            for row in rows:
                self.assertEqual(row['rendering']['blurredPaths'],1)
                self.assertGreater(row['visible'],14*8)
                self.assertGreater(row['rendering']['sampledFaces'],0)

    def test_disconnected_highlights(self):
        with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(work)
            model=sample(folder)
            svg=model['source']['svg']
            svg[2][2][2][1]['stdDeviation']='.9 1.4'
            svg[3][3][2][1]['d']='M13 20q4-6 10 2v3H13zM74 35c7-5 9-5 12 1v4H74z'
            # The gap between highlights crosses many moving faces of the same sheet.
            vertices=[[x,y] for y in range(0,73,8) for x in range(0,97,8)]
            faces=[]
            for i,(x,y) in enumerate(vertices):
                if x<96 and y<72:faces.extend([[i,i+1,i+14],[i,i+14,i+13]])
            model['rig']['skins'][0]['mesh']=dict(vertices=vertices,triangles=faces)
            model['rig']['forms'][0]['keys'][0]['value']['offsets']=[
                [2*math.sin(y/8),1.5*math.sin(x/8)] for x,y in vertices]
            rows=native_layer(browser,folder,model,'cloth','glow',[(48,36),(96,72),(288,216)],[.25,.5])
            for row in rows:
                self.assertLess(row['rendering']['sampledFaces'],len(faces))
                self.assertEqual(row['rendering']['blurredPaths'],1)

    def test_unsupported_source_uses_whole_group(self):
        with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(work)
            model=sample(folder)
            effect=model['source']['svg'][2][2]
            effect.append(['feOffset',{'dx':'15','dy':'0'}])
            source=folder/'offset.json'
            source.write_text(json.dumps(model),encoding='utf8')
            page=folder/'offset.html'
            pack(source,page)
            doc=truth_page(browser,page,(192,144))
            info=doc.evaluate("renderTruth(.5).modeling.meshes.cloth.rendering")
            self.assertEqual(info['method'],'svg-sampling')
            doc.close()
