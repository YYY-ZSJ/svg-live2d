"""实色轮廓在错相、反射、原画孔和离线图集之间保持独立。"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

import numpy as np
from PIL import Image
from test_batch_browser import FLAGS, STEPS, verify, sync_playwright
from test_atlas_browser import verify as verify_atlas
from observe import HERE

FIXTURE = """
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';

const m=blankProject('双窗',180,120);
m.source.svg.push(['circle',{cx:'164',cy:'13',r:'8',fill:'#7890aa','fill-opacity':'0.8'}],
  ['g',{id:'panel',transform:'translate(2 3)',opacity:'.8'},
    ['path',{id:'door',d:'M12 20H65V76H12Z M24 30H45V61H24Z',fill:'#f08040','fill-rule':'evenodd'}]],
  ['g',{id:'rail',transform:'translate(175 0) scale(-1 1)'},
    ['path',{id:'stripe',d:'M20 95 C46 72 96 116 150 86',fill:'none',stroke:'#188ded',
      'stroke-linecap':'round','stroke-linejoin':'round','stroke-width':'5'}]]);
const key={parameter:'slide',at:1};
const {draft}=prepareEdit(documentSession(m),{
  paint:[
    {id:'door',points:{region:[10,20,68,60],by:[84,0],counts:[8],key:{...key,create:true}}},
    {id:'stripe',points:{region:[70,65,68,54],kind:'handle',counts:[2],by:[0,-26],key}}
  ],keys:{params:{slide:[[0,0,'linear'],[1,1,'linear'],[2,.5,'linear'],[3,.25,'linear'],[4,0]]}}
});
console.log(JSON.stringify(draft.model));
"""


def positions(root, name, i):
    for backend in ['svg', 'gl']:
        image = np.asarray(Image.open(root / f'{name}-4-{i}-{backend}.png').convert('RGBA'))
        for k, amount in enumerate([0, 1, .5, .25]):
            # The first sample displays the four actors one second apart.
            x, y = k % 2 * 360, k // 2 * 240
            offset = int(168 * amount)
            rgb = image[y+56, x+40+offset].astype(int)
            assert max(abs(rgb - [240, 128, 64, 204])) <= 3, (backend, k, rgb)
            assert not image[y+90, x+72+offset, 3], (backend, k, 'hole')
            assert not image[y+56, x+(40 if amount == 1 else 300), 3], (backend, k, 'old')


def check_fallbacks(browser, html):
    page = browser.new_page()
    page.goto(html.as_uri())
    page.wait_for_function('!!window.svgLive2D')
    issues = page.evaluate("""async()=>{
      const {model,createBatch}=svgLive2D;
      const {loadModel}=await import('studio/web-runtime.mjs');
      const list=[];
      for(const change of ['gradient','mask','dashes','use']){
        const m=structuredClone(model),svg=m.source.svg;
        const door=svg.find(n=>n[1]?.id==='panel'),stripe=svg.find(n=>n[1]?.id==='rail')[2][1];
        if(change==='gradient'){
          svg.push(['defs',{},['linearGradient',{id:'wash',spreadMethod:'repeat'},
            ['stop',{offset:'0','stop-color':'red'}],['stop',{offset:'1','stop-color':'blue'}]]]);
          door[2][1].fill='url(#wash)';
        }else if(change==='mask'){
          svg.push(['defs',{},['clipPath',{id:'cut',clipPathUnits:'objectBoundingBox'},
            ['rect',{x:'0',y:'0',width:'1',height:'.75'}]]]);
          door[1]['clip-path']='url(#cut)';
        }else if(change==='use')svg.push(['use',{href:'#rail'}]);
        else stripe['stroke-dasharray']='2 3';
        const host=document.createElement('div');
        document.body.append(host);
        try{
          const batch=await createBatch(loadModel(m),{host});
          batch.dispose();
        }catch(e){list.push(e.message);}
        if(host.childElementCount)throw Error('失败后残留画布');
        host.remove();
      }
      return list;
    }""")
    page.close()
    assert len(issues) == 4 and all('SVG' in s for s in issues), issues
    return issues


def run(root, software, echo):
    root.mkdir(parents=True)
    flags = FLAGS if software else [s for s in FLAGS if s != '--disable-gpu']
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, api.chromium.launch(
            channel='chrome', args=flags) as browser:
        folder = Path(tmp)
        project = folder/'door.json'
        project.write_bytes(subprocess.check_output(['node', '--input-type=module', '-e', FIXTURE], cwd=HERE))
        delivery = verify_atlas(browser, folder, 'door', project)
        with zipfile.ZipFile(folder/'pma.zip') as package:
            for tier in json.loads(package.read('manifest.json'))['tiers']:
                assert [r['target'] for r in tier['layers'] if r.get('outline')] == ['door', 'stripe']
        frames = [f for item in delivery['packages'] for f in item['frames']]
        worst = max(f['max'] for f in frames)
        assert worst == 0, worst
        STEPS['door'] = [(dt, '') for dt in [0, .125, .375, .5, .29, .71, .89, 1.11]]
        poses = [verify(browser, folder/'sdk/index.html', 'door', n, root, (720, 480)) for n in [1, 4]]
        positions(root, 'door', 0)
        fallbacks = check_fallbacks(browser, folder/'sdk/index.html')
        if echo:
            sdk = folder/'echo'
            subprocess.run(['node', HERE/'cli.mjs', 'sdk', echo, sdk], check=True, stdout=subprocess.DEVNULL)
            STEPS['echo'] = [(dt, '') for dt in [0, .23, .215, .115, .22, .9]]
            poses.append(verify(browser, sdk/'index.html', 'echo', 1, root, (1024, 768)))
        for row in poses:
            assert row['worst']['mae'] < 2 and row['worst']['strong'] < .02, row
        report = dict(chrome=browser.version, adapter=delivery['packages'][0]['adapter'],
                      atlasFrames=len(frames), atlasMax=worst, fallbacks=fallbacks, poses=poses)
        (root/'report.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf8')
        print('atlas',len(frames),worst,report['adapter'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--software', action='store_true')
    parser.add_argument('--echo', type=Path, help='附加《回声》挑眉工程')
    args = parser.parse_args()
    run(args.out, args.software, args.echo)