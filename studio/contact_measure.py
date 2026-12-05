"""Score the registered moving contacts in material space, including direction and spill."""
import math

from contact_case import DRIVERS, P, WRAPS, PARTS

def probes(private):
    rows=[]
    def add(key,target,pt,other,group,follow=None):
        b={'target':other,'point':pt} if other else {'world':pt}
        rows.append(({'id':key,'a':{'target':target,'point':pt},'b':b},group,follow))
    for target,points in P['fixed'].items():
        for i,pt in enumerate(points):add(f'{target}/{i}',target,pt,None,'stationary')
    for target in ['strap_front','strap_return']:add('grip/'+target,target,P['grip'],'hand_raised','grip')
    for i,pt in enumerate(P['seam']):add(f'seam/{i}','bodice',pt,'strap_front','seam',P['seamFollow'])
    for target in WRAPS:
        for i,pt in enumerate(P['wraps'][target]):add(f'{target}/{i}',target,pt,'leg_back','rightKnee')
    for target,pt in P['heldOutChecks']['private' if private else 'public'].items():
        add(target,target,pt,'leg_front' if target=='front_leg_wrap' else 'hand_raised','outsideReviews')
    return rows

def rotated(point,pivot,degrees):
    a=math.radians(degrees);x,y=point[0]-pivot[0],point[1]-pivot[1]
    return [pivot[0]+math.cos(a)*x-math.sin(a)*y,pivot[1]+math.sin(a)*x+math.cos(a)*y]

def grade(report,rows,reviewed=()):
    checks={};tol=P['surfaceTolerance'];problems={}
    for probe,group,follow in rows:
        key=probe['id'];point=probe['a']['point'];peak=-1;worst=None;unmeasured=0;isolated={}
        for row in report['frames']:
            observed=next((r for r in row['contacts'] if r['id']==key),None)
            if observed is None:unmeasured+=1;continue
            err=observed['error']
            if follow is not None:
                hand=rotated(point,DRIVERS['grip'][0],row['pose']['pull']*P['action']['angles']['pull'])
                expected=[x+follow*(y-x) for x,y in zip(point,hand)]
                err=max(err,math.dist(observed['a'],expected),math.dist(observed['b'],expected))
            if err>peak:peak=err;worst=row['time']
            if row['time'] in P['action']['isolatedTimes'].values():
                isolated[str(row['time'])]=[round(v-o,4) for v,o in zip(observed['a'],point)]
        touched=any(end.get('target') in reviewed for end in (probe['a'],probe['b']))
        checks[key]={'group':group,'directlyReviewed':touched,'maxError':round(peak,5) if worst is not None else None,'time':worst,
                     'missingFrames':unmeasured,'pass':unmeasured==0 and peak<=tol,'displacementAtPeaks':isolated}
    for item in report['summary']:
        if item['code']!='contact-gap':problems[item['code']+'/'+item['id']]=item['sampleCount']
    cohorts={}
    for name,touched in [('direct',True),('outside',False)]:
        selected=[c for c in checks.values() if c['directlyReviewed']==touched]
        cohorts[name]={'correct':sum(c['pass'] for c in selected),'total':len(selected),'unmeasurable':sum(bool(c['missingFrames']) for c in selected)}
    return {'correct':sum(int(c['pass']) for c in checks.values()),'total':len(checks),'contacts':checks,'cohorts':cohorts,'diagnostics':problems,
            'frames':len(report['frames']),'closedLoop':report['frames'][0]['contacts']==report['frames'][-1]['contacts']}

def semantic(page):
    roles={t:k for _,k,ts in PARTS for t in ts}
    # Blind the semantic tokens, retain original geometry, hierarchy and references.
    return page.evaluate(r"""async roles=>{
      const {svgStructure}=await import('studio/structure-svg.mjs'),m=studio.snapshot();
      function measure(data,lookup){
        const parts=svgStructure(data).parts,rows={};
        for(const [id,truth] of Object.entries(roles)){
          const part=parts.find(p=>p.id===lookup(id));
          rows[id]={kind:part?.kind??null,owner:part?.owner??null,
            identity:part?.kind===truth,rightLegOwner:part?.owner===lookup('leg_back')};
        }
        return {rows,correct:Object.values(rows).filter(r=>r.identity).length,total:Object.keys(rows).length,
          declaredRightKneeOwners:['right_knee_band','right_knee_band_edge','knee_wrap'].filter(id=>rows[id].rightLegOwner).length};
      }
      const labeled=measure(m,id=>id),ids=new Map();
      function walk(n,fn){if(!Array.isArray(n))return;fn(n);for(const c of n.slice(2))walk(c,fn);}
      walk(m.source.svg,n=>{if(n[1].id)ids.set(n[1].id,'n'+ids.size);});
      walk(m.source.svg,n=>{const a=n[1];for(const k of Object.keys(a)){
        if(k==='id')a.id=ids.get(a.id);
        else if(k==='aria-label'||k==='inkscape:label'||k.startsWith('data-'))delete a[k];
        else if(typeof a[k]==='string')a[k]=a[k].replace(/url\(#([^)]+)\)/g,(_,id)=>'url(#'+(ids.get(id)??id)+')');
      }});
      return {labeled,anonymized:measure(m,id=>ids.get(id))};
    }""",roles)
