"""用同一原稿、动作与播放器对照拆分前、仅拆路径、拆分并继承骨权重。"""
import argparse
from copy import deepcopy
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,pack
from test_continuation_play import editor,error_for,exec_cmd,rig
from test_export_media import difference,screenshot_surface,truth_page
from score_hair_continuations import write_json
from test_compound_paint import download

TIMES=(0,.25,.5,1,1.5,2)
QUERY={'contour':'coat','subpath':1,'splitId':'coat-island','pixelSize':96}


def fixture(d):
    svg=d/'path.svg'
    svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64"><rect width="96" height="64" fill="white"/><g transform="translate(2 3)"><path id="coat" fill="#4a6593" d="M15 14h18v16H15z M54 21h12v10H54z"/></g></svg>',encoding='utf8')
    m=import_project(svg);p='swing'
    m['rig']['parameters']={p:{'min':-1,'max':1}};m['pose']={p:0}
    m['rig']['bones']=[{'id':'wrist','parent':None,'x':20,'y':22,'angle':0,'length':30,'drivers':{'x':[{'parameter':p,'gain':14}]}}]
    m['rig']['skins']=[{'id':'coat-skin','target':'coat','weights':{'wrist':1}}]
    m['animation']={'duration':2,'loop':True,'tracks':{p:[[0,0,'linear'],[.5,1,'linear'],[1,0,'linear'],[1.5,-1,'linear'],[2,0]]}}
    return m


def proposal(page,query=QUERY):
    return page.evaluate('q=>studio.sourceStroke(q)',query)['separation']


def split_in_editor(page,work):
    original=page.evaluate('studio.source()'),rig(page)
    split=proposal(page);command=split['command']
    assert split['peak']==0 and command['op']=='batch',split
    # Keep the old, source-only operation as a negative control.
    exec_cmd(page,{**command,'commands':[c for c in command['commands'] if c['op']!='skin.set']})
    write_json(work/'unbound.json',page.evaluate('studio.snapshot()'))
    exec_cmd(page,{'op':'undo'})
    assert '冲突' in error_for(page,command)
    command=proposal(page)['command']
    invalid=deepcopy(command)
    inherited=next(c['value'] for c in invalid['commands'] if c['op']=='skin.set')
    inherited['weights']={'missing':1}
    assert '权重' in error_for(page,invalid)
    assert (page.evaluate('studio.source()'),rig(page))==original
    page.locator('summary').filter(has_text='检查复合路径的填色和孔洞').click()
    for field,key in [('id','contour'),('index','subpath'),('new','splitId'),('size','pixelSize')]:
        page.locator(f'[data-contour-{field}]').fill(str(QUERY[key]))
    page.locator('[data-contour-run]').click()
    page.wait_for_function("!document.querySelector('[data-contour-apply]').disabled")
    page.locator('[data-contour-apply]').click()
    saved=page.evaluate('studio.source()'),rig(page)
    assert saved[1]['skins']==[*original[1]['skins'],{'id':split['inheritedSkin'],'target':'coat-island','weights':{'wrist':1}}]
    page.locator('#undo').click()
    assert (page.evaluate('studio.source()'),rig(page))==original
    page.locator('#redo').click()
    assert (page.evaluate('studio.source()'),rig(page))==saved
    download(page,work/'bound.json')
    return saved[1]['skins'][-1]


def check_other_bindings(page,model,work):
    nested=deepcopy(model);parent=nested['source']['svg'][-1]
    parent.append(['path',{'id':'lining','fill':'#e79110','d':'M15 42h9v5h-9z M41 42h7v5h-7z'}])
    r=nested['rig']
    r['bones'].append({**r['bones'][0],'id':'shoulder','drivers':{'y':[{'parameter':'swing','gain':6}]}})
    r['skins'][0]['weights']={'wrist':2,'shoulder':1}
    r['skins'].append({'id':'coat-skin-copy','target':parent[1]['id'],'weights':{'shoulder':1}})
    page.evaluate('m=>studio.load(m)',nested)
    write_json(work/'nested.json',nested)
    exec_cmd(page,proposal(page)['command'])
    child=rig(page)['skins'][-1]
    assert child['weights']==r['skins'][0]['weights'] and child['id'] not in {s['id'] for s in r['skins']}
    inherited=proposal(page,{**QUERY,'contour':'lining','splitId':'lining-island'})
    exec_cmd(page,inherited['command'])
    assert rig(page)['skins']==[*r['skins'],child]
    download(page,work/'nested-bound.json')
    return nested,child


def check_unsupported(page,nested):
    parent=nested['source']['svg'][-1];r=nested['rig'];blocked={}
    order={'id':'layer','parent':parent[1]['id'],'targets':['lining','coat'],'parameter':'swing','range':[0,1]}
    mesh={'vertices':[[0,0],[80,0],[0,50]],'triangles':[[0,1,2]]}
    color={'id':'paint','target':'coat','keys':[{'at':0,'alpha':1},{'at':1,'alpha':.6}]}
    for reason,cmd in [
        ('网格蒙皮',{'op':'skin.set','value':{**r['skins'][0],'mesh':mesh}}),
        ('材质轨道',{'op':'material-set','owner':'master','id':'paint','value':color}),
        ('绘序',{'op':'order.set','value':order}),
        ('局部绘序',{'op':'binding.set','kind':'crossing','value':{**order,'lower':'coat','upper':'lining','region':[0,0,80,50]}}),
        ('关键形',{'op':'form.set','value':{'id':'sway','target':'coat','axes':[{'parameter':'swing','keys':[0,1]}],
                                        'keys':[{'at':[1],'value':{'move':[5,1]}}]}})]:
        page.evaluate('m=>studio.load(m)',nested)
        exec_cmd(page,cmd);before=page.evaluate('studio.snapshot()')
        result=proposal(page)
        assert 'command' not in result and reason in result['reason'],result
        assert page.evaluate('studio.snapshot()')==before
        blocked[reason]=result['reason']
    patch={'id':'joint','rule':{'id':'joint','material':'coat','front':'lining','back':parent[1]['id'],'coverage':'material-contour'},
           'objects':[],'inferred':True,'confirmation':'回归夹具','contour':{'beforeD':'M0 0','d':parent[2][1]['d'],'evidence':{'method':'enclosed-void'}}}
    page.evaluate('m=>studio.load(m)',{**nested,'exposures':[patch]})
    result=proposal(page)
    assert 'command' not in result and '补片' in result['reason'],result
    blocked['补片']=result['reason']
    print('多骨混合、ID 冲突、父组继承和拒绝检查通过',list(blocked),flush=True)
    return blocked


def render(browser,work,name):
    html=work/(name+'.html');pack(work/(name+'.json'),html)
    page=truth_page(browser,html,(96,64))
    frames=[];transforms=[]
    for t in TIMES:
        frames.append(screenshot_surface(page,t))
        transforms.append(page.evaluate("""()=>Object.fromEntries([...document.querySelectorAll('path')].map(p=>{
          const m=p.getScreenCTM();return [p.id,[m.a,m.b,m.c,m.d,m.e,m.f]];
        }))"""))
    page.close()
    return frames,transforms


def verify(browser,work):
    m=fixture(work);before=work/'before.json';write_json(before,m)
    page=editor(browser,work,before,'editor')
    direct=split_in_editor(page,work)
    nested,child=check_other_bindings(page,m,work)
    blocked=check_unsupported(page,nested)
    page.close()
    report={'times':TIMES,'size':[96,64],'directSkin':direct,'mixedSkin':child,'blocked':blocked}
    for source,cases in [('before',['unbound','bound']),('nested',['nested-bound'])]:
        reference,original=render(browser,work,source)
        assert difference(reference[0],reference[2])['over8']>0,'原动画没有实际运动'
        for case in cases:
            images,transforms=render(browser,work,case)
            diff=[difference(a,b) for a,b in zip(reference,images)]
            report[case]=diff
            print(case,'整幅渲染差',list(zip(TIMES,diff)),flush=True)
            if case=='unbound':
                assert [d['over8'] for d in diff]==[0,140,240,0,240,0]
            else:
                for prior,current in zip(original,transforms):
                    for target in prior:
                        assert current[target]==current[target+'-island']==prior[target],(prior,current)
                # Integer translations require exact pixels. Fractional blended translations
                # rasterize separate SVG edges independently, with the existing 2/255 tolerance.
                assert all(d['max']==0 if case=='bound' else d['over2']==0 for d in diff),diff
    report['checks']={'ui':True,'api':True,'undoRedo':True,'staleRejected':True,'rollback':True,'saveReopen':True,
                      'uniqueSkinId':True,'parentOnly':True,'mixedWeights':True,'sameScreenCTM':True,'unsafeRejected':True}
    return report


if __name__=='__main__':
    if not __debug__:raise RuntimeError('请启用 Python 断言执行回归检查')
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report',nargs='?',type=Path,help='验收结果 JSON 文件')
    output=parser.parse_args().report
    with tempfile.TemporaryDirectory() as td,sync_playwright() as api,browser_for(api) as browser:
        result=verify(browser,Path(td))
    if output:
        output.parent.mkdir(parents=True,exist_ok=True)
        write_json(output,result)
