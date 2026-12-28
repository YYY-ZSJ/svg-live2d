"""Replay the fixed crossed-leg pin with a larger material surface and inferred, local back paint."""
import argparse
import json
import tempfile
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from observe import browser_for, open_page, pack
from test_creation_chain import capture
from test_limb_binding import BASE, TIMES
from test_export_media import difference
from test_limb_span_motion import lost_alpha
from test_skin_topology_editor import save
from verify_head import sheet
from verify_structure import command,write

SOURCE=BASE/'span/lotus-local-pin.svgrig.json'
MASTER='contact/native-path-11'
BOUNDS=[19,94,92,32]
LAP={'id':'lap','view':[21,93,91,32],'width':546,'height':192}
FULL={'id':'full','view':[0,0,128,128],'width':512,'height':512}
TIMING=[i/8 for i in range(17)]


def read(path):return json.loads(path.read_bytes())


def extend_in_editor(browser,src,dst,skin_id,bounds,work):
    html=work/'editor.html';pack(src,html,'editor');page=open_page(browser,html,(1280,900),False)
    ui=page.locator('details').filter(has=page.get_by_label('建模类别')).first;ui.locator('summary').first.click()
    ui.get_by_label('建模类别').select_option('skin');ui.get_by_label('建模条目').select_option(skin_id)
    ui.get_by_text('编辑网格拓扑与诊断翻折',exact=True).click()
    def snapshot():return page.evaluate('id=>studio.snapshot().rig.skins.find(s=>s.id===id)',skin_id)
    old=snapshot();ui.get_by_label('扩边后的局部范围（x y 宽 高）').fill(' '.join(map(str,bounds)))
    ui.get_by_role('button',name='保留原顶点并扩展网格').click();after=snapshot()
    assert len(after['mesh']['vertices'])>len(old['mesh']['vertices']),page.locator('#msg').inner_text()
    page.locator('#undo').click();assert snapshot()==old;page.locator('#redo').click();assert snapshot()==after;save(page,dst);page.close()
    cli=work/'cli-extension.json';write(cli,read(src));command(cli,[{'op':'skin.topology','id':skin_id,'action':'extend','bounds':bounds}]);assert read(dst)['rig']==read(cli)['rig']


def pictures(browser,project,work,view=LAP,times=TIMES):
    entry=work/(project.stem+'.html');pack(project,entry);page=open_page(browser,entry,(800,680),False)
    try:return capture(page,work/(project.stem+'-'+view['id']+'.zip'),view,times)[1]
    finally:page.close()


def classify(original,current):
    counts=lost_alpha(original,current);low=current[:,:,3]<=5;lost=low&(original[:,:,3]>=250)
    _,labels,_,_=cv2.connectedComponentsWithStats(low.astype('uint8'),connectivity=4)
    outside=np.unique(np.r_[labels[0],labels[-1],labels[:,0],labels[:,-1]])
    counts['enclosed']=int((lost&~np.isin(labels,outside)).sum());counts['exterior']=counts['pixels']-counts['enclosed']
    return counts


def link(path,ids):
    command(path,[{'op':'meshLink.set','value':{'id':'calf-link-'+str(i),'target':'native-path-'+str(i),'source':MASTER,'render':'path'}} for i in ids])


def complete(browser,path):
    command(path,[{'op':'group','members':['native-path-'+str(i)],'id':'back-'+str(i)} for i in (4,5)]+
        [{'op':'group','members':['native-path-'+str(i) for i in (10,11,12)],'id':'front-calf'}]);reports=[]
    for i,roi in [(4,[[64,110],[73,110],[73,115],[64,115]]),(5,[[84,105],[97,105],[97,110],[84,110]])]:
        rule={'id':'calf-contact-'+str(i),'front':'front-calf','back':'back-'+str(i),'material':'native-path-'+str(i),
              'roi':roi,'times':TIMING,'resolution':160,'evidence':'原画显示前腿填色及描边盖住后件；检查局部缺失能否从相邻已有材质延续。'}
        entry=path.with_suffix('.html');pack(path,entry);page=open_page(browser,entry,(720,720),False)
        try:report=page.evaluate('r=>studio.exposure(r)',rule)
        finally:page.close()
        proposal=report.get('proposal')
        if proposal:command(path,[{'op':'exposure.apply','candidate':report,'note':'依据局部实际显露、后件相邻画色和源件恢复。隐藏轮廓为推测。'}])
        reports.append({k:report[k] for k in ('rule','grid','missingUnion','unsupported','proposal','restCheck')})
    return reports


def run(out):
    out.mkdir(parents=True,exist_ok=True);old=BASE/'joint-review/lotus-two-joints.svgrig.json'
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as browser:
        work=Path(t);wide=work/'extended.json';extend_in_editor(browser,SOURCE,wide,MASTER,BOUNDS,work)
        projects={'original':old,'pin':SOURCE,'extensionOnly':wide}
        for name,base,ids in [('narrowPaint',SOURCE,[10,12]),('lineOnly',wide,[12]),('frontPaint',wide,[10,12])]:
            p=work/(name+'.json');write(p,read(base));link(p,ids);projects[name]=p
        proofs={}
        for name,base in [('lineCompleted','lineOnly'),('paintCompleted','frontPaint')]:
            p=work/(name+'.json');write(p,read(projects[base]));proofs[name]=complete(browser,p);projects[name]=p
        native=pictures(browser,old,work);frames={};stills=[];surface_checks={}
        for name,path in projects.items():
            if name=='original':continue
            imgs=pictures(browser,path,work);assert difference(native[0],imgs[0])['max']==0 and difference(imgs[0],imgs[-1])['max']==0
            frames[name]=[{'time':t,**classify(a,b)} for t,a,b in zip(TIMES,native,imgs)]
            if name in ('pin','narrowPaint','frontPaint','lineCompleted','paintCompleted'):
                for sample in (.5,1.5):
                    image=Image.fromarray(imgs[TIMES.index(sample)].astype('uint8'));bg=Image.new('RGB',image.size,'#aed0c7');bg.paste(image,mask=image.getchannel('A'))
                    stills.append((name+' '+str(sample)+' s',bg))
            if name in ('pin','paintCompleted'):
                m=read(path);skin=next(s for s in m['rig']['skins'] if s['id']==MASTER)
                surface_checks[name]={'originalWeights':skin['vertexWeights'][:5],'originalMaterialVertices':skin['mesh']['vertices'][:5],
                                      'originalFaces':skin['mesh']['triangles'][:4],'tracks':m['animation']['tracks']}
        assert surface_checks['pin']==surface_checks['paintCompleted']
        assert frames['pin'][12]['pixels']==20 and frames['pin'][36]['pixels']==73
        assert frames['pin']==frames['extensionOnly']
        assert all(f['pixels']==0 for f in frames['lineCompleted'])
        assert all(f['enclosed']==0 for f in frames['paintCompleted'])
        assert max(f['exterior'] for f in frames['paintCompleted'])<max(f['exterior'] for f in frames['narrowPaint'])
        full_a=pictures(browser,SOURCE,work,FULL);full_b=pictures(browser,projects['paintCompleted'],work,FULL)
        protection=max(difference(a[:368],b[:368])['max'] for a,b in zip(full_a,full_b));assert protection==0
        assert all(difference(full_a[i],full_b[i])['max']==0 for i in (0,-1))
        result={'times':TIMES,'crop':LAP,'full':FULL,'scope':'same action and Noto source; prospective outer contour has no hidden-layer ground truth',
                'upperBodyMaxDifference':protection,'sameOriginalVerticesWeightsFacesAndTracks':True,'bounds':BOUNDS,'uiUndoRedoSaveCli':True,
                'referenceConditions':{'native':'right ankle only, frozen previous baseline','pin':'both original pin controls'},'frames':frames,'completions':proofs,'humanSeconds':None}
        sheet(out/'lap.png',stills,width=250);write(out/'replay.json',result)
        with zipfile.ZipFile(out/'lotus.zip','w',zipfile.ZIP_DEFLATED) as z:
            for name in ('lineCompleted','paintCompleted'):z.write(projects[name],name+'.svgrig.json')
            z.write(BASE/'NOTICE.txt','NOTICE.txt');z.write(BASE/'LICENSE.txt','LICENSE.txt')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path);run(parser.parse_args().output)
