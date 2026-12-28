"""Build a real two-project package and observe a relative image after moving it offline."""
import hashlib
import base64
import json
import re
import subprocess
import sys
import tempfile
from io import BytesIO
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for
from release import AI_GUIDE,BINDING_GUIDE,HERE,copy_source
from test_release import check_skill_links,cli,opened,validate_zip,verify


def check_binding_example(root,work):
    guide=(root/'source'/BINDING_GUIDE).read_text(encoding='utf-8')
    examples=[json.loads(block) for block in re.findall(r'^```json\n(.*?)\n```$',guide,re.M|re.S)]
    command=next(example for example in examples if example['op']=='batch')
    svg=work/'pendant.svg'
    svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><path id="pendant" d="M40 20L44 60L40 64L36 60Z"/></svg>',encoding='utf-8')
    project=work/'working.json';draft=work/'draft.json';recipe=work/'binding.json'
    subprocess.run([sys.executable,'-B','-X','utf8',root/'source/studio/import_svg.py',svg,project],check=True)
    original=project.read_bytes()
    recipe.write_text(json.dumps(command),encoding='utf-8')
    cli(root,'preview',project,recipe,draft)
    assert project.read_bytes()==original
    part=cli(root,'review-structure',draft,'review/drop')
    assert part['candidates'][0]['origin']=='agent-review' and part['history'][-1]['note']
    assert part['targets']==['pendant'] and part['bindings']
    assert 'dropSwing' in cli(root,'info',draft)['parameters']
    cli(root,'undo',draft)
    assert 'dropSwing' not in cli(root,'info',draft)['parameters']
    cli(root,'redo',draft)
    assert cli(root,'review-structure',draft,'review/drop')['targets']==part['targets']


def check_recipes(root,work):
    studio=root/'source/studio'
    examples=studio/'examples'
    for path in ('observatory-stage.html','artist-wave/answer.json','artist-wave/polish.json',
                 'artist-parrot/pose.json','artist-parrot/detail.json','artist-parrot/audit.json','artist-parrot/evidence.json',
                 'scene-instance/plan.json','scene-patch/revise.json','artist-owl/night2.svg','artist-owl/beats.json','artist-owl/beats-arc.json',
                 'ai-local-repair.md','check-local-repair.py','ai-drawing.md','artist-catch28/replay.py',
                 'artist-catch28/night.json','artist-catch28/cut.json','artist-catch28/mask.json',
                 'artist-catch28/rig.json','artist-catch28/gesture.json','artist-catch28/repair.json',
                 'ai-outline-query.md','ai-leaf-redraw.svg','ai-leaf.svg','ai-leaf-shift.svg',
                 'find-points/clear.json','find-parts/calls.json','find-unmatte/edge.json',
                 'find-unmatte/overlap.svg','find-unmatte/proof.json','find-unmatte/ribbon.json',
                 'find-unmatte/ribbon-bend.json','find-unmatte/ribbon-ease.json','find-unmatte/ribbon-audit-short.json',
                 'find-unmatte/ribbon-cuts.json','find-unmatte/ribbon-cuts-proof.json'):
        assert (examples/path).is_file(),path
    assert (studio/'art-desk/build.mjs').is_file()
    portrait=root/'source/examples/portrait-acting'
    assert (portrait/'story.webp').is_file() and (portrait/'detail.webp').is_file()
    draft=work/'琥珀原稿'
    subprocess.run(['node',portrait/'prepare.mjs',draft],check=True)
    for recipe in [draft/'script.json',examples/'amber-eyes.json']:
        assert cli(root,'ai',draft/'source.json','do',recipe,'--brief')['ok']
    rig=work/'缎带试摆.json'
    cli(root,'ai',examples/'ai-ribbon.svgrig.json','do',examples/'ai-ribbon.rig.json','--out',rig,'--brief')
    saved=rig.read_bytes()
    preview=cli(root,'ai',rig,'do',examples/'ai-ribbon.gust.json','--brief')
    bake=preview['dynamics']['bake']
    assert bake['maxError']<=bake['tolerance']<bake['refresh']['beforeError']
    assert rig.read_bytes()==saved


def run():
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp);src=tmp/'author';src.mkdir();assets=src/'paint';assets.mkdir()
        Image.new('RGB',(5,7),'#cbc198').save(assets/'角色.png')
        svg=src/'art.svg';svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 7"><image id="sheet" width="5" height="7" href="paint/%E8%A7%92%E8%89%B2.png"/></svg>',encoding='utf-8')
        project=src/'image.json';project.write_text(json.dumps(import_project(svg)),encoding='utf-8')
        original=BytesIO();Image.new('RGB',(5,7),'#de2978').save(original,format='PNG');uri='paint/%E8%A7%92%E8%89%B2.png'
        recipe=src/'recolor.json';recipe.write_text(json.dumps({'op':'resource-set','uri':uri,'mime':'image/png','data':base64.b64encode(original.getvalue()).decode()}),encoding='utf-8')
        profile=tmp/'profile.json';profile.write_text(json.dumps({'title':'Studio 验收','projects':[
            {'id':'mouse','project':str(HERE/'examples/mouse-head.svgrig.json'),'commands':str(HERE/'motion-mouse.json'),'source':'已有鼠耳回归工程','license':'本地回归试用'},
            {'id':'relative-image','project':str(project),'commands':str(recipe),'source':'测试创建的单色 PNG','license':'测试夹具'}]}),encoding='utf-8')
        fixed=tmp/'固定源码输入';copy_source(fixed)
        def build_from_snapshot(dest):
            result=subprocess.run([sys.executable,'-X','utf8',str(fixed/'source/studio/release.py'),str(profile),str(dest)],capture_output=True,text=True,encoding='utf-8')
            if result.returncode:
                raise RuntimeError('从精简源码重建失败\n'+result.stderr[-1600:])
            return json.loads(result.stdout)
        archive=tmp/'bundle.zip';first=build_from_snapshot(archive);second=build_from_snapshot(tmp/'repeat.zip')
        assert first['sha256']==second['sha256'],'相同输入构建出的 ZIP 不一致'
        # Relocate the original resource; neither testing nor restaging can resolve its old path.
        (assets/'角色.png').rename(tmp/'原附件.png')
        report=verify(archive);dest=tmp/'解压后';dest.mkdir();validate_zip(archive,dest)
        launcher=dest/'成片转Spine.cmd';studio=dest/'source/studio'
        assert launcher.is_file() and (studio/'examples/chain-evidence/chain.svgrig.json').is_file()
        command=[launcher] if sys.platform=='win32' else [sys.executable,'-B',studio/'spine_media.py']
        frames=studio/'examples/export-evidence/frames.zip'
        subprocess.run([*command,frames],check=True,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL)
        assert Path(str(frames)+'.spine-frames.zip').is_file()
        for notice in ('LICENSE','docs/RIGHTS.md'):
            assert (dest/'source'/notice).read_bytes()==(HERE.parent/notice).read_bytes(),notice
        check_skill_links(dest)
        check_binding_example(dest,tmp)
        check_recipes(dest,tmp)
        audit=subprocess.run(['node',str(dest/'source/studio/cli.mjs'),'diagnostics',str(dest/'projects/relative-image/project.svgrig.json'),'--pure-vector'],capture_output=True,text=True,encoding='utf-8')
        assert audit.returncode==1 and json.loads(audit.stdout)['issues'][0]['at']=='#sheet'
        with sync_playwright() as api,browser_for(api) as browser:
            ctx=browser.new_context(offline=True,viewport={'width':800,'height':550})
            menu=ctx.new_page();menu.goto((dest/'index.html').as_uri())
            menu.locator('summary').click()
            guide=(HERE.parent/AI_GUIDE).read_text(encoding='utf-8')
            prompts=menu.locator('textarea[readonly]').all()
            assert len(prompts)==guide.count('```text')>0
            for prompt in prompts:
                prompt.click()
                assert prompt.input_value() in guide
                assert prompt.evaluate('t=>t.selectionStart===0 && t.selectionEnd===t.value.length && t.value.length>0')
            menu.close()
            page=opened(ctx,dest/'projects/relative-image/player.html')
            sheet=page.locator('#drawing svg #sheet');assert sheet.get_attribute('href').startswith('data:image/png;base64,')
            assert 'paint/%E8%A7%92%E8%89%B2.png' in page.evaluate('studio.source()')
            shot=Image.open(BytesIO(sheet.screenshot())).convert('RGB');assert shot.getpixel((shot.width//2,shot.height//2))==(222,41,120)
            ui=opened(ctx,dest/'projects/relative-image/editor.html')
            resources=ui.locator('details').filter(has=ui.locator('[data-r="write"]'))
            resources.locator('summary').click()
            ui.locator('[data-r="list"]').select_option(uri)
            old=ui.evaluate('u=>studio.resources(u).sha256',uri)
            contents=BytesIO();Image.new('RGB',(5,7),(21,190,77)).save(contents,format='PNG');data=contents.getvalue();new=hashlib.sha256(data).hexdigest()
            ui.locator('[data-r="file"]').set_input_files({'name':'green.png','mimeType':'image/png','buffer':data});ui.locator('[data-r="write"]').click()
            ui.wait_for_function('([u,h])=>studio.resources(u).sha256===h',arg=[uri,new]);assert new in resources.locator('[data-r="info"]').text_content()
            changed=Image.open(BytesIO(ui.locator('#drawing svg #sheet').screenshot())).convert('RGB');pixel=changed.getpixel((changed.width//2,changed.height//2));assert pixel==(21,190,77)
            ui.locator('#undo').click();assert ui.evaluate('u=>studio.resources(u).sha256',uri)==old
            ui.locator('#redo').click();assert ui.evaluate('u=>studio.resources(u).sha256',uri)==new
            ui.locator('[data-r="remove"]').click();assert ui.evaluate('studio.resources().length')==1
            ui.locator('[data-r="detach"]').click();ui.locator('[data-r="remove"]').click();ui.wait_for_function('studio.resources().length===0')
            ui.locator('#undo').click();ui.locator('#undo').click();assert ui.evaluate('u=>studio.resources(u).references',uri)==['sheet']
            with ui.expect_download() as d:ui.locator('#save').click()
            saved=tmp/'资源编辑.svgrig.json';d.value.save_as(saved);ui.close()
            ui=opened(ctx,dest/'projects/relative-image/editor.html');ui.set_input_files('#file',str(saved));ui.wait_for_function('([u,h])=>studio.resources(u).sha256===h',arg=[uri,new]);ctx.close()
        return {**report,'zipRepeatable':True,'relativeImagePixel':[222,41,120],'replacedImagePixel':pixel,
                'resourceUIUndoRemoveReopen':True,'skillLinksAndBinding':True,'promptCount':len(prompts)}


if __name__=='__main__':print(json.dumps(run(),ensure_ascii=False,indent=2))
