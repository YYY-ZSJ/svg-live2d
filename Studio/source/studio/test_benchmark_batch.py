"""只在短测试中插入可控长帧，检查预算报告是否指向真正耗时的那一次更新。"""
import tempfile
import unittest
from pathlib import Path
from benchmark_batch import build_sdk, delay_summary, MEASURE, FLAGS, sync_playwright
from profile_batch import hot_functions


class DelayTest(unittest.TestCase):
    def test_truncated_script_url(self):
        prefix='data:text/javascript;base64,'
        sources={'a.mjs':prefix+'5Yqo55S7','b.mjs':prefix+'5Yqo5L2c'}
        call=dict(functionName='sample',scriptId='9',lineNumber=4,url=sources['a.mjs'][:-1])
        node=dict(callFrame=call,hitCount=8)
        self.assertEqual(hot_functions([node],sources),{'sample a.mjs:5':8})
        call['url']=prefix+'5Yqo'
        self.assertEqual(hot_functions([node],sources),{'sample script 9:5':8})

    def test_worker_measurement_is_nested(self):
        previous=dict(phases=dict(barrierMs=30,workerMaxMs=31,applyMs=10),eyeUploadBytes=24)
        rows=[[2,50,48,40,42,40,8,previous],[3,98,48,5,6,42,6,previous]]
        d=delay_summary(rows,30)
        self.assertEqual(d['updatesByLongestPhase'],{'barrierMs':1})
        self.assertEqual(d['updatesWithEyeUpload'],1)
        self.assertEqual(d['worst'][0]['previous'],previous)

    def test_callback_verification(self):
        check=dict(inspection=dict(snapshotMs=.4,glCheckMs=32))
        d=delay_summary([[60,500,45,6,39,40,5,check],[61,545,50,5,7,50,2]],30)
        self.assertEqual(d['callbacksByLongestCheck'],{'glCheckMs':1})
        self.assertNotIn('previous',d['worst'][0])

    def test_categories(self):
        durations=[(0,50,0,0),(1,50,45,48),(2,50,4,45),(4,63,6,8),(5,51,20,25),(7,40,6,8)]
        rows=[[step,0,elapsed,update,callback,45,13] for step,elapsed,update,callback in durations]
        d=delay_summary(rows,30)
        self.assertEqual(d['groups'],dict(initial=1,update=1,callback=1,between=1,mixed=2))
        self.assertEqual(d['maxConsecutive'],3)
        self.assertEqual(len(d['worst']),5)
        self.assertEqual(d['worst'][0]['betweenMs'],55)
        self.assertEqual(delay_summary([],30)['maxConsecutive'],0)
        full=delay_summary(rows,30,keep_all=True)
        self.assertEqual(full['worst'],d['worst'])
        self.assertEqual([r['frame'] for r in full['records']],[r[0] for r in rows])

    def test_late_update(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api:
            html,_=build_sdk(Path(tmp),'sleeve')
            with api.chromium.launch(channel='chrome',args=FLAGS) as browser:
                page=browser.new_page()
                page.goto(html.as_uri())
                page.wait_for_function('!!window.svgLive2D')
                script=MEASURE.replace('const updateMs=now()-t;',"""
                    if(intervals.length===2){
                      await new Promise(r=>setTimeout(r,110));
                      stats.timings.advanceMs=111;
                      stats.eyeUploadBytes=1234;
                    }
                    const updateMs=now()-t;""")
                data=page.evaluate(script,[1,1.5,30,True,True,0,True])
                row=next(row for row in data['delays'] if row[0]==2)
                self.assertGreater(row[3],100)
                self.assertEqual(row[-1]['phases']['advanceMs'],111)
                self.assertEqual(row[-1]['eyeUploadBytes'],1234)
                self.assertEqual(data['remainingNodes'],0)
                self.assertEqual(data['glErrors'],0)

    def test_playhead_at_end_and_loop(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api:
            html,_=build_sdk(Path(tmp),'sleeve')
            with api.chromium.launch(channel='chrome',args=FLAGS) as browser:
                page=browser.new_page()
                signatures=[]
                for loop,workers in [(False,0),(True,0),(True,1)]:
                    page.goto(html.as_uri())
                    page.wait_for_function('!!window.svgLive2D')
                    page.evaluate("""async()=>{
                      const {loadModel}=await import('studio/web-runtime.mjs');
                      const source=structuredClone(svgLive2D.model);
                      source.animation.loop=false;
                      source.animation.events=[{id:'land',name:'落脚',time:.5}];
                      window.svgLive2D={...svgLive2D,model:loadModel(source)};
                    }""")
                    data=page.evaluate(MEASURE,[2,4,30,True,True,workers,True,loop,1])
                    self.assertEqual(data['minDistinctClocks'],2)
                    self.assertEqual(data['frames'],4)
                    self.assertEqual(data['comparisonCount'],1)
                    self.assertEqual(data['eventCounts'],[2,2] if loop else [1,1])
                    self.assertEqual(data['replayedEvents'],4 if loop else 2)
                    signatures.append(data['playback'].pop('samplesSHA256'))
                    self.assertEqual(len(signatures[-1]),64)
                    self.assertEqual(data['playback'],dict(duration=3,loop=loop,fixedHz=1,simulatedSeconds=4,
                        minDistinctPlayheads=2 if loop else 1,endTimes=[1,2.5] if loop else [3,3]))
                self.assertNotEqual(signatures[0],signatures[1])
                self.assertEqual(signatures[1],signatures[2])

    def test_playback_boundaries(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api:
            html,_=build_sdk(Path(tmp),'sleeve')
            with api.chromium.launch(channel='chrome',args=FLAGS) as browser:
                page=browser.new_page()

                def run(script,workers=0,playback=True):
                    page.goto(html.as_uri())
                    page.wait_for_function('!!window.svgLive2D')
                    page.evaluate("""async()=>{
                      const {loadModel}=await import('studio/web-runtime.mjs');
                      const source=structuredClone(svgLive2D.model);
                      source.animation.events=[{id:'step',name:'脚步',time:.5}];
                      window.svgLive2D={...svgLive2D,model:loadModel(source)};
                    }""")
                    return page.evaluate(script,[4,4,30,True,True,workers,True,True,1,playback])

                start='start=now();let last=start'
                guard=MEASURE.replace(start,"""const original=gl.getError.bind(gl);
                    gl.getError=()=>{throw Error('计时中调用了 getError');};
                    """+start).replace('const glStatus=','gl.getError=original;const glStatus=')
                periodic=run(MEASURE,playback=False)
                self.assertEqual(periodic['replayIndices'],[0,2,3])
                for workers in (0,1):
                    data=run(guard,workers)
                    self.assertNotIn('failure',data)
                    self.assertEqual(data['replayIndices'],[0,1,2,3])
                    self.assertEqual(data['replayUpdates'],16)
                    self.assertEqual(data['terminalChecks'],4)
                    self.assertEqual(data['replayedEvents'],8)
                    self.assertEqual(data['playback']['samplesSHA256'],periodic['playback']['samplesSHA256'])
                    self.assertFalse(data['glStatus']['contextLost'])
                    self.assertGreaterEqual(data['glStatus']['finalCheckMs'],0)
                    self.assertEqual(data['glErrors'],0)

                marker='const updateMs=now()-t;'
                invalid=run(guard.replace(marker,'if(cpu.length===1)gl.enable(-1);'+marker))
                self.assertEqual(invalid['glStatus']['after'],[0x0500])
                self.assertIn('failure',invalid)
                corrupted=run(guard.replace('const playback={','terminal[1].pose.turn+=1;const playback={'))
                self.assertEqual(corrupted['maxPoseDifference'],1)
                self.assertIn('failure',corrupted)
                lost=run(guard.replace(marker,"""if(cpu.length===1){
                    gl.getExtension('WEBGL_lose_context').loseContext();
                    await new Promise(r=>setTimeout(r,10));
                  }"""+marker))
                self.assertTrue(lost['glStatus']['contextLost'])
                self.assertIn('failure',lost)
                self.assertEqual(lost['remainingNodes'],0)
