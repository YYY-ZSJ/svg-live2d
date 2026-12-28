"""Repeat the published second cohort with four registered local confirmations and fixed visual comparison rules."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

from import_svg import import_project
from observe import HERE
from verify_cohort_motion import compare_motion
from verify_structure import command,visible_scores,write
from verify_structure_cohort import code_sha,counts,sha
from vision_anime_structure import run as analyze_anime
from vision_capture import grab
from vision_review import propose
from vision_seed_features import WEIGHT_NAME
from vision.weights import FILES


def read(path):
    return json.loads(path.read_bytes())


def prepare(case,registered,project):
    ref=read(case/'reference.json');src=case/registered['original']
    assert sha(src)==registered['originalSha256']==ref['sourceSha256'] and sha(case/'reference.json')==registered['referenceSha256']
    model=import_project(src);write(project,model)
    side=max(ref['rasterSize']);source=analyze_anime(project,side,fusion='adjacent')
    rgb,codes,table=grab(project,model['view'],side,offline=True)
    assert hashlib.sha256(rgb.tobytes()).hexdigest()==registered['rgbSha256']==source['reference']['rgbSha256']
    command(project,[{'op':'structure.import','value':source}]);automatic=read(project)
    seeds={}
    if not 0<len(ref['seeds'])<=4:raise ValueError('本协议至多允许四处已登记的局部判读')
    for kind,x,y in ref['seeds']:
        target=table.get(int(codes[y,x]))
        if target is not None:
            assert seeds.setdefault(target,kind)==kind
    if seeds:command(project,[{'op':'structure.confirm','id':id_,'value':{'kind':kind},'note':'已登记的局部原稿判读'} for id_,kind in seeds.items()])
    return read(project),rgb,codes,table,ref,seeds,automatic


def compare(case,entry,old,project,motion_out=None):
    model,rgb,codes,table,ref,seeds,automatic=prepare(case,entry,project)
    def evaluate(s):return visible_scores(s,codes,table,ref)['points']
    all_rows={'initial':evaluate(automatic['structure']),'seedsOnly':evaluate(model['structure'])};suggestions={}
    ready={'A':automatic,'B':automatic}
    for method in ('color','context'):
        try:
            output=propose(model,rgb,codes,table,method)
        except ValueError as exc:
            if method!='color' or '有充分可见像素的实色部件' not in str(exc):raise
            output=model['structure']
        all_rows[method]=evaluate(output)
        suggestions[method]={p['id']:p['appearanceSuggestion'] for p in output['parts'] if 'appearanceSuggestion' in p}
        if motion_out is not None:
            path=project.with_name(method+'.json');write(path,model)
            if suggestions[method]:command(path,[{'op':'structure.applyPaintSuggestions','value':output,'parts':list(suggestions[method])}])
            saved=read(path);assert evaluate(saved['structure'])==all_rows[method]
            ready['L' if method=='color' else 'C']=saved
    outside={k:[r for r in v if r['target'] not in seeds] for k,v in all_rows.items()}
    stats={k:counts(v) for k,v in outside.items()}
    if old is not None:
        assert stats['initial']==old['assisted']['before']['outsideConfirmedObjects']
        assert stats['color']==old['assisted']['after']['outsideConfirmedObjects']
        assert outside['initial']==[r for r in old['rows']['native/adjacentC'] if r['target'] not in seeds]
    record={'seeds':seeds,'excludedDirectPoints':len(all_rows['initial'])-len(outside['initial']),
            'counts':stats,'countsIncludingConfirmed':{k:counts(v) for k,v in all_rows.items()},'points':all_rows,
            'suggestions':suggestions,'source':entry['originalSha256'],'rgb':entry['rgbSha256']}
    if motion_out is not None:
        motion_out.mkdir(parents=True,exist_ok=True)
        record['motion']=compare_motion(automatic,{k:s['structure'] for k,s in ready.items()},ref,codes,table,motion_out,saved_models=ready)
    return record


def main(cohort,out,protocol=None):
    registry=read(cohort/'freeze.json');out.mkdir(exist_ok=True,parents=True);reports={}
    if protocol:
        frozen=read(protocol)
        if sha(cohort/'freeze.json')!=frozen['dataSha256']:raise ValueError('试验素材的登记摘要不匹配')
        for name,expected in frozen['codeSha256'].items():
            if code_sha(HERE/name)!=expected:raise ValueError('请在登记的源码上复现 '+name)
        from vision_material_fusion import ADJACENT_WEIGHTS
        if (frozen['weights']['descriptor']!=FILES[WEIGHT_NAME][1] or frozen['weights']['fusion']!=sha(ADJACENT_WEIGHTS)):
            raise ValueError('冻结的材质或视觉特征模型不符')
    with tempfile.TemporaryDirectory() as temp:
        for name,entry in registry['cases'].items():
            old=None if protocol else read(cohort/'first-pass'/name/'result.json')
            record=compare(cohort/name,entry,old,Path(temp)/(name+'.json'),out/name if protocol else None)
            write(out/(name+'.json'),record);reports[name]=record['counts']
            print(name,{k:[v['correct'],v['wrong'],v['abstained']] for k,v in record['counts'].items()},flush=True)
    scores={}
    for method in ('initial','color','context'):
        scores[method]={}
        for metric in ('correct','wrong','abstained'):
            rates=[r[method][metric]/r[method]['points'] for r in reports.values()]
            scores[method][metric]=sum(rates)/len(rates)
    write(out/'summary.json',{'protocol':sha(protocol) if protocol else 'post-hoc known authors; registered four seeds; direct objects excluded',
          'sourceRegistry':sha(cohort/'freeze.json'),'descriptorWeightSha256':FILES[WEIGHT_NAME][1],'perAuthor':reports,
          'equalAuthorMean':scores,'humanOperationSeconds':None});print(scores)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('cohort',type=Path);parser.add_argument('out',type=Path)
    parser.add_argument('--protocol',type=Path,help='新作者的事前登记，含评分程序、算法和数据摘要')
    options=parser.parse_args();main(options.cohort,options.out,options.protocol)
