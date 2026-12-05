"""Prepare the registered five-author crossover study and run each automatic condition from its source."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

from import_svg import import_project

HERE=Path(__file__).resolve().parent
COHORT=HERE/'examples/holdout/cohort-5'
STUDY='cohort5-visible-paint-motion-v1'
CONDITIONS=('baseline','automatic','assisted','manual')


def read(path):
    return json.loads(Path(path).read_bytes())


def write(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8',newline='\n')


def sha(path):
    with path.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()


def identity(file):
    text=subprocess.check_output(['node',str(HERE/'cli.mjs'),'review-identity',str(file)])
    return json.loads(text)['sha256']


def schedule(cases,operators):
    names=list(cases);jobs=[]
    for oi,operator in enumerate(operators):
        seq=0
        for phase in range(len(CONDITIONS)):
            for j in range(len(names)):
                i=(j+oi+phase)%len(names);name=names[i];condition=CONDITIONS[(oi+i+phase)%len(CONDITIONS)]
                seq+=1
                jobs.append({**cases[name],'schema':'svg-live2d.review-trial/1','study':STUDY,'caseId':name,'operator':operator,
                    'condition':condition,'sequence':seq,'trialId':f'{operator}-{seq:02d}-{name}-{condition}'})
    return jobs


def prepare(output,operators):
    if len(operators)<3 or len(set(operators))!=len(operators):raise ValueError('交叉作业需要至少三个不同代号')
    if any(not op.isascii() or not op.replace('-','').replace('_','').isalnum() for op in operators):raise ValueError('请采用简短的字母、数字代号')
    if output.exists():raise FileExistsError('请为作业包选择新目录')
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        root=Path(tmp)/'study';sources=root/'start';jobs_dir=root/'jobs';sources.mkdir(parents=True);jobs_dir.mkdir()
        cases={}
        for name,record in read(COHORT/'freeze.json')['cases'].items():
            src=COHORT/name/record['original'];ref=read(COHORT/name/'reference.json')
            if sha(src)!=record['originalSha256'] or sha(COHORT/name/'reference.json')!=record['referenceSha256']:raise ValueError('冻结素材或评价区已改变 '+name)
            dest=sources/(name+'.svgrig.json');write(dest,import_project(src))
            move=ref['motion']
            cases[name]={'entry':'start/'+dest.name,'registeredSource':record['originalSha256'],'registeredEntry':identity(dest),
                'task':move['task'],'motionKind':move['kind'],'roi':move['roi'],'rasterSize':ref['rasterSize'],'author':record['author'],'license':record['license']}
        jobs=schedule(cases,operators)
        for j in jobs:write(jobs_dir/(j['trialId']+'.json'),j)
        write(root/'schedule.json',{'study':STUDY,'cases':cases,'operators':operators,'trials':jobs})
        subprocess.run(['node',str(HERE/'cli.mjs'),'new',str(Path(tmp)/'blank.json'),'结构评测','400','500'],check=True,stdout=subprocess.DEVNULL)
        subprocess.run(['node',str(HERE/'cli.mjs'),'pack',str(Path(tmp)/'blank.json'),str(root/'editor.html'),'editor'],check=True,stdout=subprocess.DEVNULL)
        shutil.copyfile(COHORT/'README.md',root/'作品授权.md');shutil.copyfile(HERE/'review-study.md',root/'操作说明.md')
        root.rename(output)
    return {'jobs':len(jobs),'operators':operators,'cases':list(cases),'directory':str(output)}


def planned_job(kit,trial):
    handle=read(kit/'schedule.json')
    row=next((r for r in handle['trials'] if r['trialId']==trial),None)
    if handle['study']!=STUDY or not row:raise ValueError('没有对应的预登记作业')
    return row


def auto_draft(kit,trial,output):
    from verify_cohort_motion import KEYS,pick_candidate
    from vision_capture import grab
    from verify_structure import command
    row=planned_job(kit,trial)
    if row['condition']=='manual':raise ValueError('完整人工条件应从起始工程制作')
    if output.exists():raise FileExistsError('请保留先前尝试，另选输出目录')
    src=kit/row['entry'];m=read(src)
    if identity(src)!=row['registeredEntry']:raise ValueError('起始工程摘要不符')
    output.parent.mkdir(parents=True,exist_ok=True);start=time.perf_counter()
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        work=Path(d);candidate=work/'analysis.json';method='fine-only' if row['condition']=='baseline' else 'material-consensus'
        subprocess.run(['node',str(HERE/'cli.mjs'),'analyze',str(src),str(candidate),'--method',method,'--max-side',str(max(row['rasterSize'])),'--offline'],check=True,stdout=subprocess.DEVNULL)
        struct=read(candidate);_,codes,table=grab(src,m['view'],max(row['rasterSize']),offline=True)
        chosen=pick_candidate(struct,codes,table,{'roi':row['roi'],'kind':row['motionKind']})
        target=work/'output';target.mkdir();draft=target/'draft.svgrig.json';shutil.copyfile(src,draft)
        ops=[{'op':'structure.import','value':struct},{'op':'param.set','id':'registered-sway','value':{'min':-6,'max':6},'initial':0}]
        if chosen:ops.append({'op':'structure.bind','id':chosen,'parameter':'registered-sway'})
        ops.extend([{'op':'motion-settings','duration':2,'loop':True},{'op':'track','name':'registered-sway','keys':KEYS}])
        command(draft,ops);draft.with_name(draft.name+'.bak').unlink(missing_ok=True)
        receipt={'trialId':trial,'condition':row['condition'],'entry':row['registeredEntry'],'source':row['registeredSource'],
                 'method':method,'selected':chosen,'draftIdentity':identity(draft),'elapsedMachineMs':(time.perf_counter()-start)*1000}
        write(target/'inference.json',receipt);target.rename(output)
    return receipt


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);cmds=p.add_subparsers(dest='command',required=True)
    make=cmds.add_parser('prepare');make.add_argument('output',type=Path);make.add_argument('--operators',nargs='+',default=['P01','P02','P03'])
    run=cmds.add_parser('infer');run.add_argument('kit',type=Path);run.add_argument('trial');run.add_argument('output',type=Path)
    a=p.parse_args();result=prepare(a.output,a.operators) if a.command=='prepare' else auto_draft(a.kit,a.trial,a.output)
    print(json.dumps(result,ensure_ascii=False,indent=2))
