"""Run a real timed automatic study job, score a delivered project and keep every human field empty."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page
from report_review_study import check,summarize
from review_study import COHORT,prepare,read,sha,write
from score_review_motion import quality


def download(page,button,file):
    with page.expect_download() as d:button.click()
    d.value.save_as(file)


def run(out):
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp);kit=work/'kit';prepare(kit,['P01','P02','P03'])
        schedule=read(kit/'schedule.json');jobs=schedule['trials'];trial=jobs[0];tid=trial['trialId']
        assert len({(j['caseId'],j['operator'],j['condition']) for j in jobs})==len(jobs)==60
        for who in schedule['operators']:
            order=[j for j in jobs if j['operator']==who]
            assert all(a['caseId']!=b['caseId'] for a,b in zip(order,order[1:]))
        submissions=work/'submissions';folder=submissions/tid;folder.mkdir(parents=True)
        with sync_playwright() as api,browser_for(api) as browser:
            pg=open_page(browser,kit/'editor.html',(1100,780),False)
            pg.locator('summary').filter(has_text='修正工时与验收日志').click()
            panel=pg.locator('details').filter(has=pg.locator('[data-trial-file]')).last
            panel.locator('[data-trial-file]').set_input_files(kit/'jobs'/(tid+'.json'))
            pg.wait_for_function("document.querySelector('[data-case]').value==='allorge'")
            panel.locator('[data-type]').select_option('automation');panel.locator('[data-begin]').click()
            pg.locator('#file').set_input_files(kit/trial['entry'])
            pg.wait_for_function("studio.assessment.read().events.some(e=>e.via==='open')")
            generated=work/'infer'
            subprocess.run([sys.executable,'-B','-X','utf8',str(HERE/'review_study.py'),'infer',str(kit),tid,str(generated)],check=True)
            pg.locator('#file').set_input_files(generated/'draft.svgrig.json')
            pg.wait_for_function("studio.assessment.read().events.filter(e=>e.via==='open').length===2")
            download(pg,pg.locator('#save'),folder/'project.svgrig.json')
            panel.locator('[data-note]').fill('自动化采集完成，独立帧评分另外执行')
            panel.locator('[data-accepted]').click();download(pg,panel.locator('[data-save]'),folder/'log.json')
            pg.close();shutil.copyfile(generated/'inference.json',folder/'inference.json')
        expected=quality(kit,tid,folder/'project.svgrig.json');write(folder/'quality.json',expected)
        print('actual baseline:',{k:v for k,v in expected.items() if k!='frames'},flush=True)
        assert not expected['localVisibleMotionPassed'],expected['maxRoiErrorFraction']
        report=summarize(kit,submissions);row=next(r for r in report['trials'] if r['trialId']==tid)
        assert row['problems']==['visible-motion-failed'],row
        assert report['counts']=={'failed-verification':1,'not-started':59} and report['pairedMedianSavedMs'] is None
        assert report['clockStatuses']=={'accepted':1,'not-started':59}
        assert row['qualifiedHumanMs'] is None and row['elapsedMs']>=row['inferenceMs'] and row['inferenceMs']>0
        # The clock must also keep an invalid early stop inspectable.
        invalid=work/'invalid';invalid.mkdir()
        bad=read(folder/'log.json');bad['elapsedMs']=None;bad['status']='incomplete';bad['events'][-1]['event']='incomplete'
        bad['events'][0]['paused']=True;bad['events'][0]['operations']=[{'op':'set'}]
        next(e for e in bad['events'] if e.get('via')=='open')['identity']='different-entry'
        write(invalid/'log.json',bad)
        assert {'invalid-duration','wrong-start-project','edited-while-paused'}<=set(check(trial,invalid)['problems'])
        # Positive pixel control is the frozen reference reopened as a normal project; it contributes no operator time.
        comparison=work/'positive.json';archive=COHORT/'first-pass/editable-projects.zip'
        with zipfile.ZipFile(archive) as zipfile_:comparison.write_bytes(zipfile_.read(trial['caseId']+'/B.svgrig.json'))
        positive=quality(kit,tid,comparison);assert positive['localVisibleMotionPassed'] and positive['maxRoiErrorFraction']==0
        file=out/'operator-kit.zip'
        with zipfile.ZipFile(file,'w',compression=zipfile.ZIP_DEFLATED) as bundle:
            for item in sorted(kit.rglob('*')):
                if item.is_file():
                    info=zipfile.ZipInfo(item.relative_to(kit).as_posix());info.compress_type=zipfile.ZIP_DEFLATED;bundle.writestr(info,item.read_bytes())
        for name in ('log.json','inference.json','quality.json'):shutil.copyfile(folder/name,out/name)
        write(out/'reference-control.json',positive)
        write(out/'collection.json',{'study':schedule['study'],'registeredTrials':len(jobs),'operatorsArePlaceholders':True,'kitSha256':sha(file),
            'sampleAutomated':row,'counts':report['counts'],'clockStatuses':report['clockStatuses'],'pairedMedianSavedMs':report['pairedMedianSavedMs'],'observedHumanPairs':report['observedPairs'],
            'referenceControl':{'frames':len(positive['frames']),'neutralExact':positive['neutralExact'],'maxRoiErrorFraction':positive['maxRoiErrorFraction']}})
    print('五作者60份作业，一份自动机真实采集及独立回放，正负评分均已核实；真人配对数为0。')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);run(p.parse_args().out)
