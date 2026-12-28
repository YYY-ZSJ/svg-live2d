"""把直播动作文件送回实际编辑器，验证每个样本的减键误差、主轴与重开结果。"""
import argparse
import hashlib
import json
import tempfile
import time
from pathlib import Path
from observe import pack, sync_playwright


CHECK = """async ()=>{
  const {parameterTrack}=await import('studio/parameter-cycle.mjs');
  const frames=JSON.parse(await document.querySelector('[data-perf=recording]').files[0].text());
  const m=studio.snapshot(),clip=m.animation.clips.at(-1),layer=m.animation.layers.at(-1);
  if(layer.clip!==clip.id||clip.id!=='follow-take'||!clip.baked)throw Error('没有生成录制层');
  const channels=Object.keys(frames[0].pose),start=frames[0].time;
  if(channels.length!==Object.keys(clip.tracks).length)throw Error('通道没有完整回收');
  let peak=0,live=0,keys=0;
  for(const name of channels){
    const track=clip.tracks[name],p=m.rig.parameters[name];
    keys+=track.length;
    for(const f of frames){
      const v=parameterTrack(p,track,f.time-start,'smooth',p.timePrecision);
      peak=Math.max(peak,Math.abs(v-f.pose[name]));
    }
  }
  const times=[];
  for(const fraction of [0,.1,.25,.5,.77,.97,1]){
    const frame=frames[Math.floor(fraction*(frames.length-1))],t=frame.time-start;
    if(t===layer.end&&t!==m.animation.duration)continue;
    times.push(t);
    studio.seek(t);
    const pose=studio.observe().pose;
    for(const name of channels)live=Math.max(live,Math.abs(pose[name]-frame.pose[name]));
  }
  return {keys,peak,live,times,duration:m.animation.duration,channels:channels.length,frames:frames.length};
}"""


def load(browser,project,page_path):
    pack(project,page_path,'editor')
    p=browser.new_page(viewport=dict(width=1480,height=1010),offline=True)
    p.set_default_timeout(90000)
    p.goto(page_path.as_uri())
    p.wait_for_function('!!window.studio')
    p.evaluate('studio.pause()')
    return p


def run(args):
    args.folder.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api:
        with api.chromium.launch(channel='chrome') as b:
            errors=[]
            b.on('disconnected',lambda:errors.append('browser disconnected'))
            p=load(b,args.project,Path(tmp)/'before.html')
            p.on('pageerror',lambda e:errors.append(str(e)[:130]))
            revision,duration=p.evaluate('[studio.snapshot().revision,studio.snapshot().animation.duration]')
            p.get_by_text('表情与录音口型',exact=True).click()
            p.get_by_text('约束后烘焙与 SDK 录制',exact=True).click()
            p.fill('[data-perf=take]','follow-take')
            p.set_input_files('[data-perf=recording]',args.take)
            p.wait_for_function("document.querySelector('[data-perf=channels]').value.length>0")
            p.get_by_label('自动添加覆盖层，使用录制姿态').check()
            p.get_by_label('覆盖层过长时延长主轴，保留整段录制').check()
            start=time.perf_counter()
            p.get_by_text('试放烘焙结果',exact=True).click()
            status=p.get_by_label('烘焙统计')
            assert '键' in status.text_content(),status.text_content()
            assert p.evaluate('studio.snapshot().revision')==revision
            elapsed=time.perf_counter()-start
            print('preview',round(elapsed,3),status.text_content(),flush=True)
            p.get_by_text('建立可编辑片段',exact=True).click()
            p.wait_for_function("studio.snapshot().animation.clips?.at(-1)?.id==='follow-take'")
            result=p.evaluate(CHECK)
            result.update(previewSeconds=elapsed,sourceSeconds=duration,chrome=b.version,
                          takeSHA256=hashlib.sha256(args.take.read_bytes()).hexdigest())
            assert result['peak']<=.001000001 and result['live']<=.001000001,result
            assert not errors,errors
            project=args.folder/'baked.svgrig.json'
            with p.expect_download() as download:
                p.locator('#save').click()
            download.value.save_as(project)
            times=result['times']
            read="times=>times.map(t=>{studio.seek(t);return studio.observe().pose;})"
            reference=p.evaluate(read,times)
            p.locator('#undo').click()
            assert p.evaluate("studio.snapshot().animation.duration") == duration
            assert not p.evaluate("studio.snapshot().animation.clips?.some(c=>c.id==='follow-take')")
            p.close()
            reopened=load(b,project,Path(tmp)/'reopened.html')
            assert reopened.evaluate(read,times)==reference
            assert not errors,errors
            result.update(undo=True,reopened=True)
            print(result)
            (args.folder/'verify.json').write_text(json.dumps(result,indent=2),encoding='utf8',newline='\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    parser.add_argument('take',type=Path)
    parser.add_argument('folder',type=Path)
    run(parser.parse_args())
