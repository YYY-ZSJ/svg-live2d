"""变形轮廓的渐变、启动时隐藏的外壳和作者主动隐藏的绘片。"""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import numpy as np
from observe import HERE, browser_for, sync_playwright
from test_batch_browser import premultiplied_png, verify
from test_batch_outlines import FIXTURE, verify_atlas


COMPARE = """async()=>{
  const {outlineGradient,outlineBox}=await import('studio/batch-gradient.mjs');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('width','360');svg.setAttribute('height','216');
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  canvas.width=360;canvas.height=216;
  const a='M14 100C35 -4 224 23 296 90Q310 135 210 126T45 114Z M248 137h38v6h-38Z',result={};
  const stops='<stop offset="-.5" stop-color="#f64325" stop-opacity="0.85"/><stop offset="42%" stop-color="#50ac65" stop-opacity="0.45"/><stop offset="112%" stop-color="#4560d6"/>';
  document.body.append(svg);
  const defs='<linearGradient id="warm" x1=".1" x2=".8" y2=".72" gradientTransform="rotate(18 .5 .5)">'+stops+'</linearGradient>'
    +'<linearGradient id="tilt" href="#warm" y1=".16" gradientTransform="translate(.2 .06) skewY(-15) scale(.78 1.12)"/>'
    +'<radialGradient id="cross" href="#tilt" gradientTransform="rotate(28 .45 .5)"/>'
    +'<linearGradient id="fixed" href="#warm" x1="46" x2="83%" y1="22%" y2="88" gradientUnits="userSpaceOnUse" gradientTransform="matrix(1 .2 -.3 .75 10 0)"/>';
  for(const [name,attrs,body,transform] of [
    ['slant','x1="0.2" y1="-.1" x2=".8" y2=".85"',stops,'matrix(1 .2 -.16 1 26 4)'],
    ['flip','x1=".12" y1=".2" x2=".5" y2="1.2"',stops,'matrix(-1 0 .05 1 327 12)'],
    ['zero','x1=".5" x2=".5"',stops,'translate(8 8)'],
    ['one','', '<stop offset=".5" stop-color="rgba(100,20,123,.4)" stop-opacity=".5"/>','scale(1.1)'],
    ['jump','',stops.replace('112%','34%'),'translate(3 1)'],
    ['line','gradientUnits="userSpaceOnUse" x1="42.5px" x2="178" y2="124"',stops,'translate(13 3)'],
    ['rotate','gradientTransform="rotate(-32 .5 .5)"',stops,'translate(1 2)'],
    ['chain','href="#tilt" x2="82%"','<title>镜面</title>','matrix(-1 .012 .04 1.03 333 8)'],
    ['own','href="#tilt" gradientTransform="translate(1 0) scale(-1 1)"',stops.replace('#50ac65','#c8332c'),'translate(2 4)'],
    ['legacy','xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#fixed"','','translate(12 6)'],
    ['cross','href="#cross"','','translate(10 7)'],
    ['viewport','gradientUnits="userSpaceOnUse" y1="8%" y2="72%"',stops,'translate(13 3)']
  ]){
    svg.innerHTML='<defs>'+defs+'<linearGradient id="c" '+attrs+'>'+body+'</linearGradient></defs><path fill="url(#c)" d="'+a+'" transform="'+transform+'"/>';
    const image=new Image();
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));await image.decode();
    ctx.clearRect(0,0,360,216);ctx.drawImage(image,0,0);
    const native=ctx.getImageData(0,0,360,216).data;
    ctx.clearRect(0,0,360,216);ctx.save();
    const p=svg.lastElementChild,box=p.getBBox(),own=outlineBox(a),g=outlineGradient(svg,getComputedStyle(p).fill,'case');
    ctx.setTransform(p.transform.baseVal.consolidate().matrix);
    if(svg.getElementById('tilt').gradientTransform.baseVal.numberOfItems!==3)throw Error('改写了作者的变换列表');
    ctx.fillStyle=g.create(ctx,own);ctx.fill(new Path2D(a));ctx.restore();
    const got=ctx.getImageData(0,0,360,216).data;
    let max=0,sum=0,num=0;
    for(let i=0;i<native.length;i++){
      const d=i%4===3?Math.abs(got[i]-native[i]):Math.abs(got[i]*got[i|3]-native[i]*native[i|3])/255;
      max=Math.max(d,max);
      if(got[i|3]||native[i|3])num++;
      sum+=d;
    }
    result[name]={num,max,mean:sum/num,boxErr:Math.max(...own.map((v,i)=>Math.abs(v-[box.x,box.y,box.width,box.height][i])))};
  }
  svg.remove();
  return result;
}"""

REJECT = """async()=>{
  const {outlineGradient}=await import('studio/batch-gradient.mjs');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  document.body.append(svg);
  const wrong=[];
  for(const [name,attrs,extra=''] of [
    ['missing','href="#gone"'],
    ['loop','href="#source"','<linearGradient id="source" href="#c"/>'],
    ['collapsed','href="#ink" gradientTransform="scale(0 1)"'],
    ['units','href="#ink" gradientUnits="userSpaceOnUse" x1="10em"'],
    ['wrong','href="#pattern"','<pattern id="pattern"/>'],
    ['spread','href="#repeated"','<linearGradient id="repeated" href="#ink" spreadMethod="repeat"/>'],
    ['space','href="#ink" color-interpolation="linearRGB"'],
    ['style','href="#ink" gradientTransform="scale(2)"','<style>#c{transform:skewX(27deg)}</style>']
  ]){
    svg.innerHTML='<defs><linearGradient id="ink"><stop stop-color="blue"/></linearGradient>'
      +extra+'<linearGradient id="c" '+attrs+'/></defs>';
    try{outlineGradient(svg,'url("#c")','lid-test');}
    catch(e){if(e.message.includes('SVG lid-test'))continue;}
    wrong.push(name);
  }
  svg.remove();return wrong;
}"""


def specimen(folder, hidden=False, *, linked=False):
    project = folder/('hidden.json' if hidden else 'wash.json')
    m = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', FIXTURE], cwd=HERE))
    svg = m['source']['svg']
    panel, rail = [next(n for n in svg[2:] if n[1].get('id') == name) for name in ('panel', 'rail')]
    door = panel[2][1]
    door['fill'] = 'url(#wash-tilt)' if linked else 'url(#wash)'
    if hidden:
        door['visibility'] = 'hidden'
    panel[1]['transform'] += ' scale(1 .58)'
    panel[1]['clip-path'] = 'url(#window)'
    rail[2][1].update(stroke='url(#line-tilt)' if linked else 'url(#line)')
    svg.append(['defs', {},
                ['clipPath', {'id':'window'}, ['rect', {'width':'164', 'height':'71'}]],
                ['linearGradient', {'id':'wash-tilt', 'href':'#wash', 'gradientTransform':'rotate(18 .5 .5)'}],
                ['linearGradient', {'id':'line-tilt', 'href':'#line', 'gradientTransform':'skewY(8)'}],
                ['linearGradient', {'id':'wash', 'y2':'100%'},
                 ['stop', {'offset':'0', 'stop-color':'#f32010', 'stop-opacity':'.84'}],
                 ['stop', {'offset':'.5', 'stop-color':'#259730', 'stop-opacity':'.28'}],
                 ['stop', {'offset':'1', 'stop-color':'#1455f9', 'stop-opacity':'0'}]],
                ['linearGradient', {'id':'line', 'gradientUnits':'userSpaceOnUse', 'x1':'12', 'x2':'150px', 'y2':'4'},
                 ['stop', {'offset':'0', 'stop-color':'#72bd37'}],
                 ['stop', {'offset':'1', 'stop-color':'#760354'}]]])
    project.write_text(json.dumps(m), encoding='utf8')
    return project


class GradientTests(unittest.TestCase):
    def test_launch(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            folder = Path(tmp)
            page = browser.new_page(offline=True)
            for hide in (False, True):
                project = specimen(folder, hide)
                html = project.with_suffix('.html')
                subprocess.run(['node', 'cli.mjs', 'pack', project, html, 'release'], cwd=HERE,
                               check=True, stdout=subprocess.DEVNULL)
                page.goto(html.as_uri()+'?render=webgl&autoplay=0&time=0.45')
                page.wait_for_function("window.svgLive2D && document.body.style.visibility!=='hidden'")
                self.assertEqual(page.evaluate('!!svgLive2D.stats'), not hide, page.locator('#note').text_content())

    def test_colour_lines(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            folder = Path(tmp)
            subprocess.run(['node', 'cli.mjs', 'sdk', specimen(folder), folder/'sdk'], cwd=HERE,
                           check=True, stdout=subprocess.DEVNULL)
            page = browser.new_page(offline=True)
            page.goto((folder/'sdk/index.html').as_uri())
            page.wait_for_function('!!window.svgLive2D')
            self.assertEqual(page.evaluate(REJECT), [])
            for name, row in page.evaluate(COMPARE).items():
                with self.subTest(case=name):
                    self.assertGreater(row['num'], 80000)
                    self.assertLess(row['boxErr'], 1e-4)
                    self.assertLess(row['max'], 3)
                    self.assertLess(row['mean'], .2)

    def test_atlas_and_actors(self):
        self.check_atlas(False)

    def test_linked_atlas_and_actors(self):
        self.check_atlas(True)

    def check_atlas(self, linked):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            folder = Path(tmp)
            sample = verify_atlas(browser, folder, 'wash', specimen(folder, linked=linked))
            self.assertEqual(max(f['max'] for pkg in sample['packages'] for f in pkg['frames']), 0)
            steps = [(s, '') for s in (0, .23, .77, .69, 1.15)]
            poses = verify(browser, folder/'sdk/index.html', 'wash', 4, folder, (720, 480), steps=steps)
            self.assertLess(poses['worst']['mae'], 1)
            self.assertLess(poses['worst']['strong'], .005)
            svg, gl = [premultiplied_png((folder/f'wash-4-0-{kind}.png').read_bytes()) for kind in ('svg','gl')]
            for k, offset in enumerate((0,168,84,42)):
                x, y = k%2*360+offset, k//2*240
                for dx, dy in [(39,38), (116,42), (70,56), (119,82)]:
                    a, b = svg[y+dy,x+dx], gl[y+dy,x+dx]
                    self.assertLessEqual(np.max(abs(a-b)), 4, (k, dx, dy, a, b))
                self.assertGreater(svg[y+38,x+39,3], 90)
                self.assertEqual(svg[y+56,x+70,3], 0)
                self.assertEqual(svg[y+91,x+119,3], 0)


if __name__ == '__main__':
    unittest.main()
