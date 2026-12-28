"""Join actual clock logs, saved models and motion scores to their registered operator/case/condition."""
import argparse
import collections
import json
import math
from pathlib import Path
import statistics
import subprocess

from review_study import COHORT,identity,read,sha,write


def covered_points(case,model,objects):
    marked=set(objects);leaves=set()
    def visit(node,selected=False):
        if not isinstance(node,list):return
        name=node[1].get('id');selected=selected or name in marked
        if selected and name:leaves.add(name)
        for child in node[2:]:visit(child,selected)
    visit(model['source']['svg'])
    rows=read(COHORT/'first-pass'/case/'result.json')['rows']['consensusNative']
    return {'direct':[r['xy'] for r in rows if r['target'] in leaves],
            'notDirectlyEdited':sum(r['target'] not in leaves for r in rows),'total':len(rows)}


def observed_drafts(events,entry,generated):
    seen={entry}
    if generated:seen.add(generated)
    for e in events:
        if e.get('event')=='edit' and e.get('identity'):seen.add(e['identity'])
        if e.get('event')=='document' and e.get('via')=='open' and e.get('identity') not in seen:return False
    return True


def check(row,folder):
    file=folder/'log.json'
    if not file.exists():return {'status':'not-started'}
    log=read(file);problems=[];events=log.get('events',[])
    for k in ('trialId','caseId','operator','condition','registeredSource','registeredEntry'):
        if log.get(k)!=row[k]:problems.append('wrong-'+k)
    human=log.get('operatorType')=='human';elapsed=log.get('elapsedMs')
    duration_ok=type(elapsed) in (int,float) and math.isfinite(elapsed) and elapsed>=0
    if not duration_ok:problems.append('invalid-duration')
    times=[e.get('activeMs') for e in events]
    if not times or any(not isinstance(t,(float,int)) or not math.isfinite(t) for t in times):problems.append('invalid-clock')
    elif times!=sorted(times) or (duration_ok and abs(times[-1]-elapsed)>1):problems.append('clock-mismatch')
    opens=[e for e in events if e.get('event')=='document' and e.get('via')=='open']
    if not opens or opens[0].get('identity')!=row['registeredEntry']:problems.append('wrong-start-project')
    if any(e.get('source')!=row['registeredSource'] for e in opens):problems.append('switched-artwork')
    if any(e.get('via') in ('sync','remote') for e in events):problems.append('concurrent-edit')
    if any(e.get('paused') and e.get('operations') for e in events):problems.append('edited-while-paused')
    if log.get('status') not in ('accepted','incomplete') or not events or events[-1].get('event')!=log.get('status'):problems.append('unfinished-log')
    corrections=[op for e in events for op in e.get('operations',[]) if 'targets' in op]
    objects=sorted({i for op in corrections for i in op['targets']})
    if log.get('localDecisions')!=len(corrections):problems.append('decision-count-mismatch')
    if row['condition']=='assisted' and (len(objects)>4 or any(not op['targets'] for op in corrections)):problems.append('local-review-budget-unverified')
    if row['condition'] in ('automatic','baseline') and corrections:problems.append('automatic-condition-has-local-review')
    end=log.get('status');result={'status':end,'operatorType':log.get('operatorType'),'elapsedMs':elapsed,'decisions':len(corrections),
        'reviewedObjects':objects,'note':events[-1].get('note') if events else None,'problems':problems,'qualifiedHumanMs':None}
    if end!='accepted':return result
    if not human and log.get('selfReportedHumanMs') is not None:problems.append('machine-reported-human-time')
    if human and log.get('selfReportedHumanMs')!=elapsed:problems.append('human-duration-mismatch')
    submitted=folder/'project.svgrig.json';score_file=folder/'quality.json'
    if not submitted.is_file() or not score_file.is_file():problems.append('missing-project-or-frame-score');return result
    quality=read(score_file);current=identity(submitted)
    if quality.get('trialId')!=row['trialId'] or quality.get('projectSha256')!=sha(submitted) or quality.get('modelIdentity')!=current or log.get('finalModelIdentity')!=current:problems.append('different-scored-or-saved-project')
    if not quality.get('localVisibleMotionPassed'):problems.append('visible-motion-failed')
    result['pointCoverage']=covered_points(row['caseId'],read(submitted),objects)
    draft_identity=None
    if row['condition']!='manual':
        receipt=folder/'inference.json'
        if not receipt.is_file():problems.append('no-timed-inference-receipt')
        else:
            generated=read(receipt);draft_identity=generated.get('draftIdentity');result['inferenceMs']=generated.get('elapsedMachineMs')
            if generated.get('trialId')!=row['trialId'] or generated.get('entry')!=row['registeredEntry'] or not any(e.get('identity')==generated.get('draftIdentity') for e in opens[1:]):problems.append('draft-not-observed-in-clock')
            if row['condition'] in ('baseline','automatic') and current!=generated.get('draftIdentity'):problems.append('automatic-draft-was-edited')
    if not observed_drafts(events,row['registeredEntry'],draft_identity):problems.append('opened-an-unlogged-prepared-project')
    if not problems and human:result['qualifiedHumanMs']=elapsed
    return result


def summarize(kit,submissions):
    reg=read(kit/'schedule.json');rows=[];paired={}
    known={r['trialId'] for r in reg['trials']}
    for trial in reg['trials']:
        folder=submissions/trial['trialId']
        try:item=check(trial,folder)
        except (ValueError,KeyError,TypeError,OSError,RuntimeError,subprocess.CalledProcessError) as e:item={'status':'unusable-record','problems':[str(e)]}
        end=item['status']
        if end=='accepted':outcome='failed-verification' if item['problems'] else 'verified-'+item['operatorType']
        elif end=='not-started':outcome=end
        else:outcome='incomplete' if end=='incomplete' and not item['problems'] else 'unusable-record'
        item['result']=outcome
        rows.append({'trialId':trial['trialId'],'operator':trial['operator'],'caseId':trial['caseId'],'condition':trial['condition'],**item})
        if item.get('qualifiedHumanMs') is not None:paired.setdefault((trial['operator'],trial['caseId']),{})[trial['condition']]=item['qualifiedHumanMs']
    pairs=[{'operator':o,'caseId':c,'manualMs':v['manual'],'assistedMs':v['assisted'],'savedMs':v['manual']-v['assisted']}
           for (o,c),v in paired.items() if 'manual' in v and 'assisted' in v]
    complete=len(pairs)==len(reg['operators'])*len(reg['cases']) and len({p['operator'] for p in pairs})>=3
    cross=statistics.median(p['savedMs'] for p in pairs) if pairs else None
    return {'study':reg['study'],'registered':len(rows),'counts':dict(collections.Counter(r['result'] for r in rows)),
        'clockStatuses':dict(collections.Counter(r['status'] for r in rows)),
        'unregisteredFolders':sorted(f.name for f in submissions.iterdir() if f.is_dir() and f.name not in known),
        'trials':rows,'observedPairs':pairs,'pairedMedianSavedMs':cross,'allRegisteredPairsObserved':complete,
        'registeredLocalTaskTimeBenefit':(cross>0) if complete else None}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('kit',type=Path);p.add_argument('submissions',type=Path);p.add_argument('report',type=Path)
    a=p.parse_args();result=summarize(a.kit,a.submissions);write(a.report,result)
    print(json.dumps({k:v for k,v in result.items() if k not in ('trials','observedPairs')},ensure_ascii=False,indent=2))
