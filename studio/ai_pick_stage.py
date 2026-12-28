"""在断网本机播放器的暂停姿态上，按编辑器的选区规则拾取一组绘片。"""
import json
import sys
from pathlib import Path

from observe import browser_for, open_page, sync_playwright


def pick_frames(html, specs):
    result=[]
    with sync_playwright() as api,browser_for(api) as browser:
        page=open_page(browser,html,specs[0]['size'],offline=True,query="?trace=parts")
        for spec in specs:
            if 'file' in spec:
                width,height=spec['size']
                page.set_viewport_size(dict(width=width,height=height))
                model=json.loads(html.with_name(spec['file']).read_bytes())
                page.evaluate("model=>studio.load(model)",model)
            result.append(page.evaluate("""async ({at,points,pixels,size})=>{
                await document.fonts.ready;
                studio.seek(at);
                const {width,height}=document.querySelector('#drawing svg').getBoundingClientRect();
                if(Math.abs(width-size[0])>.01||Math.abs(height-size[1])>.01)
                  throw Error('播放器视口与取样尺寸不符');
                return {at,size,pixels,samples:studio.stageHits(points,pixels)};
            }""",spec))
    return result


if __name__=='__main__':
    html,output,request=map(Path,sys.argv[1:])
    result=pick_frames(html,json.loads(request.read_bytes()))
    output.write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')