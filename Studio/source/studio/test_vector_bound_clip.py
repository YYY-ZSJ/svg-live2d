"""Mouse-ear fringe: an edited source silhouette also drives a native use inside its existing paint clip."""
import argparse
import copy
import hashlib
import json
import re
import tempfile
import unittest
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
from observe import HERE,browser_for
from test_binding_edits import MOUSE,TIMES,capture,drawing

TARGET='v2_hair_front_B1_surface'
CLIP='v2_hair_front_B1_paint'
OWNER='hair_front_B1'
CROP=(190,160,460,407)

def node(tree,id_):
    stack=[tree]
    while stack:
        n=stack.pop()
        if n[1].get('id')==id_:return n
        stack.extend(v for v in n[2:] if isinstance(v,list))
    raise KeyError(id_)

def narrow(d,root):
    # This frozen asset uses only absolute paired coordinates for M, L and C; other command families require their own interpretation.
    assert set(re.findall('[A-Za-z]',d))=={'M','C','L','Z'}
    number=r'[-+]?(?:\d+\.?\d*|\.\d+)'
    def coord(m):
        x,y=map(float,m.groups())
        return f'{root[0]+(x-root[0])*.82:.5f} {root[1]+(y-root[1])*.84:.5f}'
    return re.sub('('+number+r')[,\s]+('+number+')',coord,d)

def explicit_project(original,updated,clip_d):
    m=copy.deepcopy(original);tree=m['source']['svg'];node(tree,TARGET)[1]['d']=updated
    clip=node(tree,CLIP);i=next(i for i,v in enumerate(clip[2:],2) if isinstance(v,list))
    use=clip[i];assert use[0]=='use' and (use[1].get('href') or use[1].get('xlink:href'))=='#'+TARGET
    clip[i]=['path',{'id':use[1]['id'],'d':clip_d}]
    return m

def change(a,b):
    return np.abs(np.asarray(a,dtype='int16')-np.asarray(b,dtype='int16')).max(axis=2)

def rest(page):
    return page.evaluate("""async id=>{const m=studio.snapshot(),s=m.rig.strands.find(v=>v.target===id);
      const {resolveRest,sourceSpaces}=await import('studio/binding-anchors.mjs'),{indexTree}=await import('studio/model.mjs');
      const r=s.anchors?resolveRest('strand',s,indexTree(m.source.svg),sourceSpaces(m.source.svg)):s;
      return {root:r.root,tip:r.tip};}""",OWNER)

def check(out=None):
    source=json.loads(MOUSE.read_text(encoding='utf8'));size=tuple(source['view'][2:])
    original=node(source['source']['svg'],TARGET)[1]['d']
    strand=next(v for v in source['rig']['strands'] if v['target']==OWNER)
    updated=narrow(original,strand['root'])
    result={'sourceProjectSha256':hashlib.sha256(MOUSE.read_bytes()).hexdigest(),'view':source['view'],'crop':CROP,
            'strand':OWNER,'surface':TARGET,'clip':CLIP,'edit':{'op':'attr','name':'d','scaleFromOriginalRoot':[.82,.84]},
            'comparison':'identical edited silhouette, independent explicit native clip d vs native use; deliberately stale clip uses the old d','samples':[]}
    with tempfile.TemporaryDirectory() as temp,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(temp)
        before=drawing(browser,tmp,'before',MOUSE,size)
        edit=drawing(browser,tmp,'edited',MOUSE,size,'editor')
        source_xml=edit.evaluate('studio.source()')
        edit.evaluate('c=>studio.dispatch(c)',{'op':'attr','id':TARGET,'name':'d','value':updated})
        result['rest']={'before':rest(before),'after':rest(edit)}
        xml=edit.evaluate('studio.source()');self_ref=node(edit.evaluate('studio.snapshot().source.svg'),CLIP)
        assert any(isinstance(i,list) and i[0]=='use' for i in self_ref[2:])
        edit.evaluate("studio.dispatch({op:'undo'})");assert edit.evaluate('studio.source()')==source_xml
        edit.evaluate("studio.dispatch({op:'redo'})");assert edit.evaluate('studio.source()')==xml
        with edit.expect_download() as pending:edit.locator('#save').evaluate('b=>b.click()')
        saved=tmp/'saved.json';pending.value.save_as(saved)
        reopened=drawing(browser,tmp,'reopened',saved,size)
        edited_model=json.loads(saved.read_text(encoding='utf8'))
        exact=drawing(browser,tmp,'explicit',explicit_project(edited_model,updated,updated),size)
        stale=drawing(browser,tmp,'stale',explicit_project(edited_model,updated,original),size)
        assert all(rest(p)==result['rest']['after'] for p in [reopened,exact,stale])
        cropped=[]
        for t in TIMES:
            b,e,a,u,s=[capture(p,t) for p in [before,exact,edit,reopened,stale]]
            output_err=change(a,e);old_err=change(b,e);stale_err=change(s,e)
            x,y,r,bt=CROP
            stats={'time':t,'fullMaxVsExplicit':int(output_err.max()),'fullAbove2VsExplicit':int((output_err>2).sum()),
                   'savedPlayerMax':int(change(a,u).max()),'cropEditedPixelsAbove8':int((old_err[y:bt,x:r]>8).sum()),
                   'cropStaleClipPixelsAbove8':int((stale_err[y:bt,x:r]>8).sum())}
            result['samples'].append(stats)
            assert stats['fullAbove2VsExplicit']==0 and stats['savedPlayerMax']==0,stats
            assert stats['cropEditedPixelsAbove8']>100 and stats['cropStaleClipPixelsAbove8']>15,stats
            if out and t in [0,1.02,3.55]:
                cropped.append((f't = {t:g}',*[v.crop(CROP) for v in [b,s,a]]))
        if out:
            out.mkdir(parents=True,exist_ok=True);w,h=CROP[2]-CROP[0],CROP[3]-CROP[1]
            contact=Image.new('RGB',(3*w,len(cropped)*(h+22)),(245,245,245));draw=ImageDraw.Draw(contact)
            for row,(time,*ims) in enumerate(cropped):
                for col,im in enumerate(ims):
                    top=row*(h+22);draw.text((col*w+4,top+4),time+' / '+['original','edited / stale clip','edited / linked clip'][col],fill='black')
                    contact.paste(im,(col*w,top+22))
            contact.save(out/'clip-replay.png')
            (out/'clip-replay.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps(result,ensure_ascii=False))
    return result

class BoundClipTests(unittest.TestCase):
    def test_edited_mouse_fringe(self):check()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--evidence',type=Path)
    check(parser.parse_args().evidence)
