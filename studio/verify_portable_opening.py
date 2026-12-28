"""离线重建公开琥珀，观察首次自动播放并对照半开区间。历史模式需本地 Git 对象。"""
import argparse
import hashlib
import io
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

from observe import HERE, browser_for, sync_playwright

ROOT = HERE.parent
BEFORE = 'd8803116c8c0f43f5134de20b157834ac1bce949'
AFTER = 'df84f55d00f0cf5adc4672a66f8d16163b685953'
LOOK = (.468, .612)  # 本段眼神已开始转向，头部还没跟过去。
BUILD = """
import fs from 'node:fs';
import path from 'node:path';
import {pack} from './storage.mjs';
import {movieClock,exportSamples} from './export-media.mjs';
const [source,out]=process.argv.slice(1),model=JSON.parse(fs.readFileSync(source));
const save=(name,mode,m=model)=>fs.writeFileSync(path.join(out,name+'.html'),pack(m,mode));
save('watch','player');save('edit','editor');save('release','release');
save('resume','editor',{...model,workspace:{...model.workspace,mode:'animation',playing:true,time:0}});
function probe(start,end,fps){
  const options={start,end,fps},samples=exportSamples(end,options);
  try{
    const {count,ticks}=movieClock(end,options);
    return {options,samples,count,ticks};
  }catch(e){return {options,samples,error:e.message};}
}
const cut=.49+1/60;
console.log(JSON.stringify({one:probe(.49,cut,60),tail:probe(cut,cut+1/60+1/48000,60),
  subTick:probe(0,1+Number.EPSILON,1),highRate:probe(600.125,600.125+1/48000,48000)}));
"""
SAMPLE = """(()=>{
  const rows=[];
  function sample(){
    const api=window.studio??window.svgLive2D;
    if(api){
      const t=api.actor?.time??document.getElementById('time').valueAsNumber;
      rows.push([performance.now(),t]);
      if(t>=1.3){
        api.pause();
        const paint=performance.getEntriesByName('first-contentful-paint','paint')[0];
        window.openingResult={rows,presented:paint?.presentationTime??null};
        return;
      }
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
})()"""


def archive(work, commit):
    # Only trusted, pinned source files. The current checkout and index stay untouched.
    names = ['studio/*.mjs', 'studio/*.js', 'studio/*.css', 'studio/*.html',
             'svg-live2d/template/vector-art.mjs', 'examples/portrait-acting', 'LICENSE']
    data = subprocess.check_output(['git', 'archive', '--format=zip', commit, '--', *names], cwd=ROOT)
    folder = work / commit
    with zipfile.ZipFile(io.BytesIO(data)) as bundle:
        bundle.extractall(folder)
    return folder


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def prepare(root, target):
    example = root / 'examples/portrait-acting'
    project = target / 'amber.svgrig.json'
    cli = ['node', root / 'studio/cli.mjs', 'ai']
    subprocess.run(['node', example / 'prepare.mjs', target], check=True)
    subprocess.check_output([*cli, target / 'source.json', 'do', target / 'script.json', '--out', project])
    subprocess.check_output([*cli, project, 'motion', '--out', target / 'amber.motion.json'])
    expected = json.loads((example / 'proof.json').read_bytes())['sha256']
    if any(sha(target / name) != digest for name, digest in expected.items()):
        raise ValueError('公开配方复算与作品记录不一致')
    return expected


def observe(api, path, query=''):
    with browser_for(api, hardware=True) as browser:
        page = browser.new_page(viewport={'width':1140,'height':830}, device_scale_factor=1, offline=True)
        page.add_init_script(SAMPLE)
        page.goto(path.as_uri()+query)
        page.wait_for_function('!!window.openingResult', timeout=20000)
        data = page.evaluate('window.openingResult')
        rows = data['rows']
        first = next(ms for ms, t in rows if t > rows[0][1])
        jump = max((b-a, a, b) for (_, a), (_, b) in zip(rows, rows[1:]))
        return dict(page=path.name+query, chrome=browser.version, start=rows[0][1],
                    firstSampleMs=round(rows[0][0], 2), firstAdvanceMs=round(first, 2),
                    firstContentPresentedMs=data['presented'], maxStep=[round(t, 6) for t in jump],
                    lookSamples=sum(LOOK[0] <= t <= LOOK[1] for _, t in rows))


def trial(api, root, project, folder):
    folder.mkdir()
    clock = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', BUILD, project, folder],
                                               cwd=root / 'studio'))
    tests = [('watch', ''), ('release', ''), ('resume', ''), ('release', '?clean=1'),
             ('release', '?time=.125&autoplay=1')]
    return dict(clock=clock, opening=[observe(api, folder / (name+'.html'), query) for name, query in tests])


def delivery(folder, project, pages):
    files = {}
    for ref in [project/'amber.svgrig.json', project/'amber.motion.json',
                pages/'edit.html', pages/'watch.html', pages/'release.html']:
        files[ref.name] = sha(ref)
        if sha(folder / ref.name) != files[ref.name]:
            raise ValueError('交接文件与本轮重建不一致 '+ref.name)
    movie = folder/'amber.mp4'
    streams = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-count_frames', '-show_entries',
        'stream=codec_type,width,height,nb_read_frames,duration,avg_frame_rate', '-of', 'json', movie]))['streams']
    video = next(track for track in streams if track['codec_type']=='video')
    if (video['width'],video['height'],int(video['nb_read_frames']),float(video['duration'])) != (1200,1170,456,7.6):
        raise ValueError('影片画幅、帧数或时长与作品不一致')
    return dict(rebuilt=files, movieSha256=sha(movie), streams=streams)


def verify(compare, folder):
    result = dict(scope='公开琥珀，每页新建离线 Chrome，1140×830，设备比例 1，允许硬件加速。'
                        '记录前 1.3 秒的刷新回调读数，不等同于实显独立帧数。时间受本机负载影响。',
                  lookSeconds=LOOK, maxStepOrder=['seconds','from','to'])
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api:
        work = Path(tmp)
        root = archive(work, AFTER) if compare else ROOT
        source = work/'source'
        result['recipe'] = prepare(root, source)
        project = source/'amber.svgrig.json'
        if compare:
            result['before'] = dict(commit=BEFORE, **trial(api, archive(work, BEFORE), project, work/'old'))
        current = trial(api, root, project, work/'new')
        result['after'] = dict(commit=AFTER if compare else 'working-tree', **current)
        clock = current['clock']
        for name, count, ticks in [('one',1,800), ('tail',2,801), ('highRate',1,1)]:
            row = clock[name]
            if (len(row['samples']),row.get('count'),row.get('ticks')) != (count,count,ticks):
                raise ValueError('导出时钟核对失败 '+name)
        if clock['subTick']['samples'] != [0,1] or 'error' not in clock['subTick']:
            raise ValueError('未保留真实尾帧或误写无法表示的 MP4 末包')
        if folder:
            result['delivery'] = delivery(folder, source, work/'new')
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--compare', action='store_true', help='从本地 Git 历史重建修订前后两组页面')
    parser.add_argument('--delivery', type=Path, help='核对同版本的琥珀六文件交接目录，需要 ffprobe')
    args = parser.parse_args()
    if args.output.exists():
        parser.error('请使用新的结果文件')
    summary = verify(args.compare, args.delivery)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf8', newline='\n') as output:
        json.dump(summary, output, indent=2, ensure_ascii=False)
        output.write('\n')
    print(json.dumps(summary['after']['opening'], ensure_ascii=False))
