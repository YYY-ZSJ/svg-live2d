"""按后件局部范围检查实际显露，比较候选的深浅底及 alpha，确认后另存。"""
import argparse
from contextlib import contextmanager
import json
import math
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from playwright.sync_api import Error as BrowserError,sync_playwright
from cli_artifacts import new_outputs,publish,request
from observe import HERE,browser_for,open_page,pack


@contextmanager
def player(project,folder):
    html=folder/'probe.html'
    try:pack(project,html,stderr=subprocess.PIPE)
    except subprocess.CalledProcessError as error:
        raise ValueError(error.stderr.decode('utf8',errors='replace').strip() or '工程无法载入') from error
    with sync_playwright() as api,browser_for(api) as browser:
        yield open_page(browser,html,(720,720),capture=False,offline=True)


def analyze(project,rule):
    with tempfile.TemporaryDirectory() as tmp,player(project,Path(tmp)) as page:
        return page.evaluate('r=>studio.exposure(r)',rule)


def summary(result):
    brief={k:result[k] for k in ('sourceRevision','grid','missingUnion','unsupported')}
    rule=result['rule']
    brief.update(ok=True,front=rule['front'],back=rule['back'],material=rule['material'],samples=len(result['samples']),
                 candidate=result['proposal'].get('kind','patch') if result.get('proposal') else None)
    if result.get('withheld'):brief['withheld']=result['withheld']
    if result.get('fullRestCheck'):brief['restChanged']=result['fullRestCheck']['changedPixels']
    if result.get('transmission'):
        data=result['transmission']
        brief['transmission']={k:data[k] for k in ('directCells','additionalCells','peakDelta') if k in data}
    return brief


def install(source,target,result,note):
    shutil.copyfile(source,target)
    command={'op':'exposure.apply','candidate':result,'note':note}
    run=subprocess.run(['node',str(HERE/'cli.mjs'),'apply',str(target),'-'],input=json.dumps(command),
                       encoding='utf8',capture_output=True)
    if run.returncode:raise ValueError(run.stderr[:300])


def check_options(args):
    if not args.project.is_file():raise ValueError('请指定原 Studio 工程文件')
    if args.seam and (args.apply_to or args.keep_visible):raise ValueError('--seam 只读，不生成候选或写入补画')
    if args.seam and args.view:raise ValueError('接缝跟随后件，用规则的 region 或 roi 选取范围')
    if args.apply_to and not (args.confirm or '').strip():raise ValueError('应用补片需用 --confirm 说明判断依据')
    if args.confirm is not None and not args.apply_to:raise ValueError('--confirm 需要 --apply-to 指定新工程')
    if args.sample is not None and not args.sheet:raise ValueError('--sample 需要 --sheet')
    if (args.width is not None or args.view) and not (args.seam or args.sheet or args.metrics or args.reference):
        raise ValueError('取景参数需要 --sheet、--metrics 或 --reference')
    if args.view and (not all(map(math.isfinite,args.view)) or min(args.view[2:])<=0):
        raise ValueError('取景需为有限数值，宽高必须为正数')
    if args.width is not None and args.width<=0:raise ValueError('取景像素宽度应为正整数')
    if args.reference and not args.reference.is_file():raise ValueError('请指定用于比对的完整工程文件')


def resolve_rule(page,value):
    if isinstance(value,str):
        rules=page.evaluate("""id=>{
          const m=studio.snapshot();
          return [...(m.exposureStudies??[]),...(m.exposures??[]).map(x=>x.rule)].filter(r=>r.id===id);
        }""",value[1:])
        if not rules:raise ValueError('工程中没有接触记录 '+value)
        if any(r!=rules[0] for r in rules):raise ValueError('同名接触条件不同，请指定规则文件')
        value=rules[0]
    report=value if 'rule' in value else None
    rule=report['rule'] if report else value
    if not isinstance(rule,dict):raise ValueError('报告缺少有效的接触规则')
    return rule,report


def inspect_contact(page,rule,report,args):
    if args.keep_visible:rule=dict(rule,paintFrame='keep-visible')
    result=page.evaluate('r=>studio.exposure(r)',rule)
    if args.apply_to and report and any(report.get(k)!=result.get(k) for k in ('inputSha256','proposal')):
        raise ValueError('工程或候选已变化，请先生成新报告并复核')
    return result


def write_record(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2),encoding='utf8')


def stage(args,folder,page,value):
    rule,previous=resolve_rule(page,value)
    if args.seam:
        from exposure_seam import inspect_seam
        result,status=inspect_seam(page,rule,args,folder/'sheet')
        if args.report:write_record(folder/'report',result)
        if args.metrics:write_record(folder/'metrics',{k:v for k,v in result.items() if k!='rule'})
        return status
    result=inspect_contact(page,rule,previous,args)
    status=summary(result)
    if args.report:write_record(folder/'report',result)
    saved=None
    if args.apply_to and result.get('proposal'):
        saved=folder/'apply_to'
        install(args.project,saved,result,args.confirm)
    if args.sheet or args.metrics or args.reference:
        from exposure_proof import proof,proof_summary
        detail=proof(page,result,saved,args.reference,args.view,args.width or 360,folder/'sheet' if args.sheet else None,args.sample)
        if args.metrics:write_record(folder/'metrics',detail)
        status['proof']=proof_summary(detail)
    return status


def run(args):
    check_options(args)
    outputs=new_outputs(args,'report','apply_to','sheet','metrics')
    rule=args.rule if args.rule.startswith('@') and not Path(args.rule).is_file() else request(args.rule)
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        with player(args.project,folder) as page:
            status=stage(args,folder,page,rule)
        if not status.get('candidate'):outputs.pop('apply_to',None)
        publish(folder,outputs)
    if outputs:status['files']={k:str(v) for k,v in outputs.items()}
    return status


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__,epilog='规则可用参考姿态画幅的 region [左,上,宽,高] 或后件局部 roi 多边形。弯曲网格需 roi。可给 fps 和可选的 from、to，含末帧，times 可额外补采。')
    p.add_argument('project',type=Path,help='原 Studio 工程')
    p.add_argument('rule',help='接触规则或上次完整报告，JSON、文件或 -，也可用 @工程内接触ID')
    p.add_argument('report',type=Path,nargs='?',help='完整候选报告 JSON')
    p.add_argument('--seam',action='store_true',help='只读接缝校样，给 front、back、region 或 roi，以及 fps、times 或 poses')
    p.add_argument('--keep-visible',action='store_true',help='修补原生轮廓时固定修前可见图案坐标，建议在首次检查后选用')
    p.add_argument('--apply-to',type=Path,help='候选确认后另存的新工程')
    p.add_argument('--confirm',help='原画判断和确认依据')
    p.add_argument('--sheet',type=Path,help='局部峰值姿态的黑白底与透明度对照 PNG')
    p.add_argument('--metrics',type=Path,help='逐姿态差异 JSON')
    p.add_argument('--reference',type=Path,help='仅用于比对的同取景独立完整工程')
    p.add_argument('--view',type=float,nargs=4,metavar=('X','Y','W','H'),help='固定工程取景，默认跟踪后件覆盖范围')
    p.add_argument('--width',type=int,help='证据采样宽度，默认 360。接缝模式指定局部网格长边，16 至 1024')
    p.add_argument('--sample',type=int,help='证据图改看指定样本序号，从 0 开始，指标仍覆盖全部姿态')
    p.add_argument('--brief',action='store_true',help='仅一行摘要，完整数据另存')
    args=p.parse_args()
    try:
        result=run(args)
        print(json.dumps(result,ensure_ascii=False,**({'separators':(',',':')} if args.brief else {'indent':2})))
    except (ValueError,OSError,BrowserError) as error:
        message=str(error).strip().split('\n',1)[0][:320] or '无法完成检查'
        print(json.dumps({'ok':False,'error':message},ensure_ascii=False,separators=(',',':')),file=sys.stderr)
        raise SystemExit(1)
