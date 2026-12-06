"""Independent replay, output and publication checks for a registered full-character workflow."""
import json
import hashlib
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np
from test_creation_chain import PEAKS, TIMES, capture, write
from test_export_display import export_bytes
from test_export_media import difference, pixels, screenshot_surface, truth_page
from test_release import validate_zip


def exported(cli, project, dest, *args):
    subprocess.run(['node',str(cli),'export-media',str(project),str(dest),*map(str,args)],check=True,capture_output=True)


def ablate(page,work,c,view,images):
    snapshot=page.evaluate('studio.snapshot()')
    part='review/'+c['part'];material=set()
    for item in snapshot['structure']['parts']:
        if item['id']==part or item.get('owner')==part:
            material.update(item['targets'])
    rig=snapshot['rig']
    ops={
        'bone':[{'op':'skin.remove','id':item['id']} for item in rig['skins'] if item['target'] in material],
        'shape':[{'op':'form.remove','id':item['id']} for item in rig['forms'] if item['target'] in material],
        'inertia':[{'op':'physics-remove','id':item['id']} for item in rig['physics'] if item['target'] in material],
        'occlusion':[{'op':'binding.remove','kind':'occlusion','id':item['id']} for item in rig['occlusion'] if item['subject'] in material],
    }
    result={}
    for name, commands in ops.items():
        _,frames=capture(page,work/(name+'.zip'),view,PEAKS,commands)
        changed=[difference(images[round(t*12)],f) for t,f in zip(PEAKS,frames)]
        result[name]={'neutralMax':changed[0]['max'],'peakPixelsOver8':max(x['over8'] for x in changed)}
        if name=='occlusion':
            l,u,w,h=c['contact'];region=np.ones(frames[0].shape[:2],dtype=bool)
            region[u-2:u+h+2,l-2:l+w+2]=False
            result[name]['outsidePixelsOver8']=max(difference(a[region].reshape(-1,1,4),images[round(t*12)][region].reshape(-1,1,4))['over8'] for t,a in zip(PEAKS,frames))
    return result


def media(cli,work,out,browser,reg,reference):
    size=reg['view'];src=out/'character.svgrig.json';opts=['--width',size['width'],'--height',size['height']]
    seq=work/'frames.zip';exported(cli,src,seq,*opts,'--fps',12,'--include-end')
    with zipfile.ZipFile(seq) as z:
        manifest=json.loads(z.read('frames.json'))
        frames=[pixels(z.read(f['name'])) for f in manifest['frames']]
        delta=max(difference(a,b)['max'] for a,b in zip(frames,reference,strict=True))
    svg=out/'peak.svg';exported(cli,src,svg,*opts,'--time',.5)
    tab=browser.new_page(viewport={'width':size['width'],'height':size['height']})
    tab.goto(svg.as_uri());svg_error=difference(pixels(tab.screenshot(omit_background=True)),reference[6]);tab.close()
    movie=out/'character.mp4';exported(cli,src,movie,*opts,'--fps',12)
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-count_frames',
        '-show_streams','-of','json',str(movie)]))['streams'][0]
    decoded=subprocess.check_output(['ffmpeg','-v','error','-i',str(movie),'-pix_fmt','rgb24','-f','rawvideo','-'])
    rgb=np.frombuffer(decoded,'uint8').reshape(-1,size['height'],size['width'],3)
    means=[]
    for m,s in zip(rgb,reference[:-1],strict=True):
        a=s[:,:,3,None];white=(s[:,:,:3]*a+255*(255-a)+127)//255
        means.append(float(abs(m.astype('int32')-white).mean()))
    return {'sequenceFrames':len(frames),'sequenceMax':delta,'standaloneSvg':svg_error,
            'movie':{'codec':probe['codec_name'],'frames':int(probe['nb_read_frames']),
                     'seconds':float(probe['duration']),'maxMeanRgbError':max(means)}}


def publish(src,work,out,reg):
    saved=out/'character.svgrig.json'
    profile={'title':'完整角色工作流复核','projects':[{'id':'kimono','title':'Girl in Kimono',
             'project':str(saved),'source':reg['sourceUrl'],'license':'CC0 1.0 · '+reg['author'],
             'assets':[str(Path(__file__).resolve().parent/'examples/holdout/kimono-workflow/original.svg')]}]}
    profile_path=work/'profile.json';write(profile_path,profile)
    archive=out/'portable.zip'
    subprocess.run([sys.executable,'-B',str(src/'release.py'),str(profile_path),str(archive)],check=True,capture_output=True)
    root=work/'unpacked';manifest=validate_zip(archive,root)
    package={'filesChecked':len(manifest['files']),'entry':'projects/kimono/','projectHash':manifest['projects'][0]['packagedProjectSha256'],
             'sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'bytes':archive.stat().st_size}
    return root,package


def delivery(src,work,out,browser,reg,rows,images,report):
    cli=src/'cli.mjs';view=reg['view'];c=reg['design'];saved=out/'character.svgrig.json'
    root,report['package']=publish(src,work,out,reg)
    project=root/'projects/kimono';size=(view['width'],view['height'])
    truth=truth_page(browser,project/'player.html',size)
    reference=[screenshot_surface(truth,t) for t in TIMES];truth.close()
    portable=browser.new_context(viewport={'width':1300,'height':850},offline=True)
    network=[]
    portable.on('request',lambda r:network.append(r.url) if r.url.startswith(('https:','http:')) else None)
    editor=portable.new_page();editor.goto((project/'editor.html').as_uri());editor.wait_for_function('!!window.studio')
    pc=report['checks']
    pc['ablations']=ablate(editor,work,c,view,images)
    exact={}
    for role in ['editor','player']:
        tab=editor if role=='editor' else portable.new_page()
        if role=='player':tab.goto((project/'player.html').as_uri());tab.wait_for_function('!!window.studio')
        tab.evaluate('studio.pause()')
        got,png=capture(tab,work/(role+'.zip'),view,TIMES)
        random_checks=[tab.evaluate('t=>studio.seek(t)',t)==rows[round(t*12)]['observation'] for t in c['playback']['randomAccess']]
        stage_deltas=[]
        for t in PEAKS:
            tab.evaluate('t=>studio.seek(t)',t)
            actual=pixels(export_bytes(tab,{'width':size[0],'height':size[1]}))
            stage_deltas.append(difference(actual,reference[round(t*12)]))
        exact[role]={'replayRowsEqual':got==rows,'outputMax':max(difference(a,b)['max'] for a,b in zip(png,images,strict=True)),
                     'randomAccess':random_checks,'defaultVsStage':stage_deltas}
        if role=='player':
            v=tab.evaluate("""async()=>{studio.seek(.3);studio.play();await new Promise(r=>setTimeout(r,160));
              const first=+document.querySelector('#current').textContent;await new Promise(r=>setTimeout(r,160));
              const second=+document.querySelector('#current').textContent;studio.pause();return [first,second];}""")
            exact[role]['continuousPlayback']=v
            tab.close()
    pc['portable']=exact;report['package']['externalRequests']=network;portable.close()
    with subprocess.Popen(['node',str(cli),'serve',str(saved),'0'],stdout=subprocess.PIPE,text=True,encoding='utf8') as server:
        tab=browser.new_page();url=server.stdout.readline().strip()
        try:
            tab.goto(url);tab.wait_for_function('!!window.studio')
            local=[]
            for t in PEAKS:
                tab.evaluate('t=>studio.seek(t)',t)
                local.append(difference(pixels(export_bytes(tab,{'width':size[0],'height':size[1]})),reference[round(t*12)]))
            pc['localDefaultVsStage']=local
        finally:
            tab.close();server.terminate()
    pc['media']=media(cli,work,out,browser,reg,reference)
