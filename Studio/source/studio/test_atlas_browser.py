"""两档预制图集与同倍率现场栅格化逐像素对照。仅生成临时输入和数值报告。"""
import argparse
import hashlib
import io
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from benchmark_batch import FLAGS, build_sdk
from observe import HERE, pack, open_page, sync_playwright, download_blob_url


COMPARE = """async ({scales,filename})=>{
  const {createBatch,model,openAtlas}=svgLive2D;
  const host=document.getElementById('stage');
  host.style.cssText='position:fixed;left:0;top:0';
  const file=document.getElementById('atlas').files[0]??window.atlasFile;
  const atlas=await openAtlas(file),out=[];
  // Keep the exact same PNGs and source. Older manifests contain no ink bounds.
  const old={read:atlas.read,manifest:structuredClone(atlas.manifest)};
  for(const tier of old.manifest.tiers)for(const layer of tier.layers)delete layer.ink;
  const session=async (scale,sampling,source)=>{
    const t=performance.now(),batch=await createBatch(model,{host,scale,sampling,atlas:source,atlasSize:atlas.manifest.atlasSize});
    const actor=batch.add(),gl=batch.canvas.getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info'),adapter=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    const startup=performance.now()-t;
    function draw(zoom){
      host.style.width=Math.ceil(zoom*model.view[2])+'px';
      host.style.height=Math.ceil(zoom*model.view[3])+'px';
      if(model.rig.parameters.blink)actor.input('atlas',{blink:Math.min(zoom,.85)});
      actor.update(.136);
      const stats=batch.render(),{width,height}=stats,pix=new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pix);
      if(gl.getError()!==gl.NO_ERROR)throw Error('GL 读回失败');
      return {stats,pix};
    }
    return {batch,draw,adapter,startup};
  };
  for(const scale of scales)for(const sampling of ['mipmap','linear','nearest']){
    const dynamic=await session(scale,sampling),saved=await session(scale,sampling,atlas);
    const tier=atlas.manifest.tiers.find(t=>t.scale===scale);
    const legacy=tier.layers.some(l=>l.ink)?await session(scale,sampling,old):null;
    const frames=[];
    for(const zoom of [.2,.5,1,Math.min(4,1600/Math.max(...model.view.slice(2)))]){
      const a=dynamic.draw(zoom),b=saved.draw(zoom),full=legacy?.draw(zoom);
      if(full&&(b.pix.length!==full.pix.length||b.pix.some((x,i)=>x!==full.pix[i])))
        throw Error('省略全透明面后与原始图集像素不一致 '+[scale,sampling,zoom]);
      if(a.stats.vertices!==b.stats.vertices||full&&b.stats.vertices>full.stats.vertices)
        throw Error('现场和预制网格点数不一致或超出原网格');
      if(!b.stats.prebuilt||b.stats.textureScale!==scale||a.pix.length!==b.pix.length)throw Error('选档或画面尺寸不一致');
      if(a.stats.textureBytes!==b.stats.textureBytes||a.stats.drawCalls!==b.stats.drawCalls)throw Error('复用后显存或批次发生变化');
      let sum=0,max=0,edges=0,edgeErr=0,colors=0;
      for(let i=0;i<a.pix.length;i+=4){
        const edge=a.pix[i+3]>0&&a.pix[i+3]<255;
        if(edge)edges++;
        for(let j=i;j<i+4;j++){
          const err=Math.abs(a.pix[j]-b.pix[j]);
          if(j<i+3&&b.pix[j]>b.pix[i+3]+1)colors++;
          sum+=err;max=Math.max(err,max);
          if(edge)edgeErr+=err;
        }
      }
      const {width,height,textureBytes,atlasPages,drawCalls,textures,bufferBytes}=b.stats;
      frames.push({width,height,zoom,textureBytes,atlasPages,drawCalls,textures,bufferBytes,
        vertices:b.stats.vertices,legacyVertices:full?.stats.vertices,mae:sum/a.pix.length,max,edges,edgeMAE:edgeErr/Math.max(1,edges*4),colors});
    }
    out.push({filename,scale,sampling,frames,adapter:saved.adapter,buildMs:dynamic.startup,loadMs:saved.startup});
    dynamic.batch.dispose();saved.batch.dispose();legacy?.batch.dispose();
  }
  return out;
}"""


def check_pixels(pma, linear):
    counts = dict(partial=0, expanded=0, worst=0)
    with zipfile.ZipFile(pma) as pre, zipfile.ZipFile(linear) as straight:
        assert pre.testzip() is None and straight.testzip() is None
        assert b'<svg' in pre.read('source.svg') and b'<path' in pre.read('uv-preview.html')
        for name in pre.namelist():
            if not name.endswith('.png'):
                continue
            a, b = [np.asarray(Image.open(io.BytesIO(z.read(name))), dtype=np.int32) for z in (pre, straight)]
            assert np.array_equal(a[..., 3], b[..., 3])
            counts['partial'] += int(((b[..., 3] > 0) & (b[..., 3] < 255)).sum())
            counts['expanded'] += int(((b[..., 3] == 0) & (b[..., :3].max(axis=2) > 0)).sum())
            err = np.abs(a[..., :3] - (b[..., :3] * b[..., 3:] + 127) // 255)
            counts['worst'] = max(counts['worst'], int(err.max()))
    assert counts['partial'] and counts['expanded'] and not counts['worst'], counts
    return counts


def build(browser, root, project, scales, size):
    editor = root/'edit.html'
    pack(project, editor, 'editor')
    page = open_page(browser, editor, (1350, 890), False)
    page.set_default_timeout(60000)
    for name in ('pma', 'repeat', 'straight'):
        opts = dict(format='studio-atlas', scales=scales, atlasSize=size, pma=name!='straight')
        url = page.evaluate('async o=>URL.createObjectURL(await studio.exportMedia(o))', opts)
        download_blob_url(page, root/f'{name}.zip', url)
    page.close()
    assert (root/'pma.zip').read_bytes() == (root/'repeat.zip').read_bytes()
    return check_pixels(root/'pma.zip', root/'straight.zip')


def verify(browser, root, name, project=None):
    if project:
        html = root/'sdk/index.html'
        subprocess.run(['node', HERE/'cli.mjs', 'sdk', project, html.parent], check=True, stdout=subprocess.DEVNULL)
    else:
        html, _ = build_sdk(root, name)
        project = root/f'{name}.json'
    scales = [.5, 1] if name=='portrait' else [1, 2]
    size = dict(sleeve=424, slash=1024, shade=352).get(name, 4096)
    raw = build(browser, root, project, scales, size)
    page = browser.new_page(viewport={'width':1280, 'height':720}, device_scale_factor=1)
    page.goto(html.as_uri())
    page.wait_for_function('!!window.svgLive2D')
    page.evaluate("""() => {
      document.getElementById('toggle').click();
      svgLive2D.actors.splice(0).forEach(a=>a.dispose());
      const input=document.getElementById('atlas'),handler=input.onchange;
      input.onchange=e=>{window.atlasFile=e.target.files[0];window.mounted=handler(e);};
    }""")
    results = []
    for filename in ('pma.zip', 'straight.zip'):
        page.set_input_files('#atlas', root/filename)
        page.evaluate('window.mounted')
        assert page.evaluate('!!svgLive2D.batch?.stats.prebuilt'), page.locator('#status').text_content()
        page.evaluate("()=>svgLive2D.batch.dispose()")
        results.extend(page.evaluate(COMPARE, dict(scales=scales, filename=filename)))
    page.close()
    return dict(name=name, pixels=raw, packages=results,
                sha256=hashlib.sha256((root/'pma.zip').read_bytes()).hexdigest())


def summarize(report):
    summary = dict(chrome=report['chrome'], adapter=report['fixtures'][0]['packages'][0]['adapter'], fixtures=[])
    for case in report['fixtures']:
        row = {k:case[k] for k in ('name','sha256','pixels')}
        row['tiers'] = []
        for group in case['packages']:
            frames = group['frames']
            entry = {k:group[k] for k in ('filename','scale','sampling')}
            entry.update({k:max(f[k] for f in frames) for k in
                          ('mae','edgeMAE','max','atlasPages','textureBytes','bufferBytes','drawCalls','colors')})
            if frames[0].get('legacyVertices') is not None:
                entry['savedVertices'] = max(f['legacyVertices']-f['vertices'] for f in frames)
            entry['frames'] = len(frames)
            row['tiers'].append(entry)
        summary['fixtures'].append(row)
    return summary


def run(args):
    flags = FLAGS if args.software else [s for s in FLAGS if s!='--disable-gpu']
    args.output.parent.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as api, api.chromium.launch(channel='chrome', args=flags) as browser:
        report = dict(chrome=browser.version, fixtures=[])
        for name in (*args.fixtures, *(['portrait'] if args.project else [])):
            with tempfile.TemporaryDirectory() as tmp:
                result = verify(browser, Path(tmp), name, args.project if name=='portrait' else None)
            report['fixtures'].append(result)
            args.output.write_text(json.dumps(report, indent=2), encoding='utf8', newline='\n')
            frames = [frame for s in result['packages'] for frame in s['frames']]
            worst = {k:max(f[k] for f in frames) for k in ('mae','edgeMAE','max','drawCalls','atlasPages','textureBytes','colors')}
            print(name, result['pixels'], worst, flush=True)
            assert worst['mae']<.1 and worst['edgeMAE']<.3 and worst['max']<=2 and not worst['colors'], worst
        if args.summary:
            args.summary.write_text(json.dumps(summarize(report), indent=2), encoding='utf8', newline='\n')


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--project', type=Path)
    parser.add_argument('--summary', type=Path)
    parser.add_argument('--software',action='store_true')
    parser.add_argument('--fixtures', nargs='*', default=['sleeve','slash','veil','avatar'])
    run(parser.parse_args())
