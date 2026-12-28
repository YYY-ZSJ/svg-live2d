"""Query the shipped browser, file CLI and live service, then use their advertised transactions and guards."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright
from observe import HERE, browser_for, open_page, pack
from test_workspace_recovery import cli


def call(url, path, command=None):
    request=Request(url+path,headers={'Content-Type':'application/json'},
                    data=json.dumps(command).encode() if command is not None else None)
    try:
        with urlopen(request,timeout=10) as response:
            return response.status,json.load(response)
    except HTTPError as error:
        return error.code,json.load(error)


def operations(d):
    result={item['op']:item for item in d['commands']}
    assert len(result)==len(d['commands'])
    return result


def run():
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        folder=Path(tmp);project=folder/'draft.json';cli('new',project,'接口取证','96','80')
        file=cli('capabilities');ops=operations(file)
        assert {'recover','preview','pack'}<=set(file['tools'])
        assert 'viewShape' in ops['binding.set']['kinds'] and ops['binding.rebind']['kinds']==['eye','strand']
        assert cli('capabilities','motion-keys-shift')['batchable'] and not ops['undo']['batchable']
        assert '未提供' in cli('capabilities','transport',ok=False)
        offline_modes={}
        for mode in ('editor','player'):
            html=folder/(mode+'.html');pack(project,html,mode);page=open_page(browser,html,(700,500),False)
            cat=page.evaluate('studio.capabilities()')
            assert cat['mode']==mode and operations(cat).keys()==ops.keys()
            assert page.evaluate("c=>[...c.queries,...c.actions].every(k=>typeof studio[k]==='function'||(k==='assessment'&&typeof studio[k]==='object'))",cat)
            doc=page.evaluate("""()=>{studio.dispatch({op:'create',id:'tile',tag:'rect',attrs:{width:'40',height:'20',fill:'red'}});
                studio.previewCommand({op:'style',name:'fill',id:'tile',value:'blue'});
                const visible=document.querySelector('#drawing #tile').getAttribute('fill');
                studio.discardPreview();return [visible,studio.inspect('tile').attrs.fill,studio.snapshot().revision];}""")
            assert doc==['blue','red',1]
            offline_modes[mode]={'operations':len(cat['commands']),'queries':len(cat['queries']),'previewAndRestore':doc};page.close()
        server=subprocess.Popen(['node',str(HERE/'cli.mjs'),'serve',str(project),'0'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf8')
        try:
            url=server.stdout.readline().strip();assert url.startswith('http://127.0.0.1:')
            status,cat=call(url,'/api/capabilities');assert status==200
            live=operations(cat)
            analysis={'crossing.measureCoverage','structure.footwearReview','structure.vision','structure.animeVision','structure.animeRefine',
                      'structure.inkMeasure','structure.limbMeasure','structure.fromRaster','structure.reviewPaint','structure.nativeMeasure',
                      'structure.rgbPairs','structure.nativePairs','structure.ridgePaint','structure.surfaceSpan','structure.measurePairMaterials',
                      'structure.sampleSource','structure.motionTargets'}
            assert set(live)-set(ops)==analysis|{'transport'}
            assert all(live[k]['scope']=='analysis' and live[k]['history']=='none' for k in analysis)
            assert 'clipInstance?' in ops['selection.set']['fields'] and 'clipContours' in cat['browserQueries']
            assert cat['post']==['/api/command','/api/preview']
            for name in ('view.key','binding.rebind','constraint.move','motion-keys-shift'):
                assert call(url,'/api/capabilities?op='+name)[1]['fields']==ops[name]['fields']
            initial=call(url,'/api/fingerprint')[1];assert cli('fingerprint',project)==initial
            cmds=[{'op':'create','tag':'path','id':'strand','attrs':{'d':'M5 5L10 25L20 24Z','fill':'coral'}},
                  {'op':'param.set','id':'angle','value':{'min':-15,'max':15,'default':0}},
                  {'op':'resource-set','uri':'voice.bin','mime':'application/octet-stream','data':'AQID'}]
            batch={'op':'batch','expectRevision':0,'expectSourceFingerprint':initial['sha256'],'commands':cmds}
            assert call(url,'/api/preview',batch)[1]['revision']==1 and cli('info',project)['revision']==0
            assert call(url,'/api/command',batch)[0]==200 and call(url,'/api/command',batch)[0]==409
            assert call(url,'/api/resources?uri=voice.bin')[1]==cli('resources',project,'voice.bin')
            assert call(url,'/api/resources')[1][0]['bytes']==3 and call(url,'/api/object?id=strand')[1]==cli('inspect',project,'strand')
            latest=call(url,'/api/fingerprint')[1];assert latest==cli('fingerprint',project) and latest!=initial
            status,err=call(url,'/api/command',{'op':'binding.rebind','kind':'eye','id':'missing','expectRevision':1})
            assert status==400 and err.get('error') and cli('info',project)['revision']==1
            assert call(url,'/api/capabilities?op=absent')[0]==400 and call(url,'/api/resources?uri=absent')[0]==400
            cli('live',url,'-',command={'op':'undo'});assert call(url,'/api/fingerprint')[1]==initial
            cli('live',url,'-',command={'op':'redo'});assert call(url,'/api/fingerprint')[1]==latest
            return {'fileOperations':len(ops),'offline':offline_modes,'httpOperations':len(live),'httpOnly':sorted(set(live)-set(ops)),
                    'objectAndResourcesAcrossClients':True,'staleRevision':409,'missingBinding':err['error'],
                    'sourceDigestBefore':initial['sha256'],'sourceDigestAfter':latest['sha256'],'undoRedoAndPreview':True}
        finally:
            server.terminate();server.wait(timeout=10)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path);args=p.parse_args()
    report=run();body=json.dumps(report,ensure_ascii=False,indent=2)+'\n';print(body)
    if args.output:args.output.parent.mkdir(exist_ok=True,parents=True);args.output.write_text(body,encoding='utf8',newline='\n')
