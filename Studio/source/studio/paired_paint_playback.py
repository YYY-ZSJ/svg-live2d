"""Measure a moving native fill against its moving ink in the actual complete-character renderer."""
import cv2
import numpy as np
from PIL import Image
from observe import pack
from replay_native_pairs import paint_effect
from test_export_media import difference,pixels,truth_page

ISOLATE="""id=>{
  const node=document.querySelector('[data-model-surface="'+CSS.escape(id)+'"]')??document.getElementById(id);
  if(!node)throw Error('找不到显示中的材质 '+id);
  const restore=[];
  for(let n=node;n.parentElement?.namespaceURI==='http://www.w3.org/2000/svg';n=n.parentElement)
    for(const sibling of n.parentElement.children)if(sibling!==n&&sibling.style&&!['defs','style','title','desc','metadata'].includes(sibling.localName)){
      const value=sibling.style.getPropertyValue('display'),priority=sibling.style.getPropertyPriority('display');
      restore.push(()=>value?sibling.style.setProperty('display',value,priority):sibling.style.removeProperty('display'));
      sibling.style.setProperty('display','none','important');
    }
  window.restoreIsolatedFill=()=>restore.forEach(fn=>fn());
}"""


def isolated_alpha(page,target):
    page.evaluate(ISOLATE,target)
    try:return pixels(page.screenshot(omit_background=True))[:,:,3]
    finally:page.evaluate('restoreIsolatedFill()')


def isolated_fill(page,target):
    return isolated_alpha(page,target)==255


def measure_pose(page,full,ids,fill,allowance,baseline):
    solid=isolated_fill(page,fill)
    assert solid.any(),fill
    ink=np.zeros(solid.shape,bool);effects={}
    for target in [*ids,fill]:
        effects[target]=paint_effect(page,full,target)
        if target in ids:ink|=np.abs(effects[target]).max(axis=2)>8
    assert ink.any(),ids
    outside=cv2.distanceTransform(np.uint8(~solid),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)
    inside=cv2.distanceTransform(np.uint8(solid),cv2.DIST_L2,cv2.DIST_MASK_PRECISE)
    flags={'out':ink&(outside>allowance),'in':ink&(inside>allowance)}
    orig,base,rest_fill=baseline if baseline is not None else (effects,flags,solid)
    return {'maxExteriorPx':float(outside[ink].max()),'maxInteriorPx':float(inside[ink].max()),
            'outside':int(flags['out'].sum()),'newOutside':int((flags['out']&~base['out']).sum()),
            'newInside':int((flags['in']&~base['in']).sum()),'inkPixels':int(ink.sum()),'opaqueFillPixels':int(solid.sum()),
            'changedFillSilhouettePixels':int((solid!=rest_fill).sum()),
            'changedContributionsOver8':{k:int((np.abs(effects[k]-orig[k]).max(axis=2)>8).sum()) for k in effects}},(orig,base,rest_fill)


def sample(browser,work,project,case):
    size,ids,fill=case['size'],case['parts'],case['fill']
    html=work/(project.stem+'.html');pack(project,html);page=truth_page(browser,html,size,geometry=True)
    poses={};measure={};folds={};baseline=None;front_delta=0;mesh_error=0;travel=0;rest=None
    for frame in [*range(49),36,12,0]:
        t=frame/24;data=page.evaluate('t=>renderTruth(t).modeling',t)
        if data['folded']:folds[str(frame)]=data['folded']
        full=pixels(page.screenshot(omit_background=True));meshes=data['meshes']
        coords=np.array(meshes[ids[0]]['surfaceMap']['svg']);targets=[*ids,fill] if fill in meshes else ids
        for target in targets:mesh_error=max(mesh_error,float(np.abs(coords-np.array(meshes[target]['surfaceMap']['svg'])).max()))
        if rest is None:rest=coords.copy()
        travel=max(travel,float(np.linalg.norm(coords-rest,axis=1).max()))
        front_delta=max(front_delta,int(np.abs(full[case['frontMask']]-case['original'][case['frontMask']]).max()))
        if frame in poses:assert difference(poses[frame],full)['max']==0,frame
        elif frame in (0,12,36,48):
            poses[frame]=full
            if frame!=48:
                result,baseline=measure_pose(page,full,ids,fill,case['allowance'],baseline)
                measure[str(frame)]=result
    page.close()
    return {'poses':measure,'neutral':difference(poses[0],case['original']),'loop':difference(poses[48],poses[0]),
            'folded':folds,'frontDelta':front_delta,'meshDeltaSvg':mesh_error,'maxTravelSvg':travel,
            'frames':49,'repeatSeekFrames':[36,12,0],'repeatSeeksExact':True},poses


def comparison_image(before,after,path):
    size=(before[0].shape[1],before[0].shape[0])
    sheet=Image.new('RGB',(size[0]*3,size[1]*2),'white')
    for j,poses in enumerate([before,after]):
        for i,frame in enumerate([0,12,36]):
            image=Image.fromarray(poses[frame].astype('uint8'))
            sheet.paste(image,(size[0]*i,size[1]*j),image)
    sheet.thumbnail((1500,1320));sheet.save(path)


def comparison(before,after,case):
    frame=max(('12','36'),key=lambda t:before['poses'][t]['newOutside'])
    old=before['poses'][frame]['newOutside'];new=after['poses'][frame]['newOutside']
    fraction=1-new/old if old else None
    b=after['poses']
    return {'worstBaselineFrame':int(frame),'before':old,'after':new,'outsideReduction':fraction,
            'sameRegisteredRange':[-14,14],
            'outerEdgeGate':fraction is not None and fraction>=.80,
            'playbackGate':not after['folded'] and after['loop']['max']==after['frontDelta']==0 and after['neutral']['over8']==0
              and after['meshDeltaSvg']<1e-8 and after['maxTravelSvg']>0
              and all(b[t]['changedFillSilhouettePixels']>0 for t in ('12','36'))
              and all(max(b[t]['changedContributionsOver8'][id_] for t in ('12','36'))>0 for id_ in [*case['parts'],case['fill']])}
