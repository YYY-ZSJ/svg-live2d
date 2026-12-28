"""无需口型参数，导入单声道 WAV 到主轴并核对左右输出、静音和独立发行页。"""
import io
import math
import struct
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path

from observe import HERE, browser_for, open_page, pack, sync_playwright
from rig_browser import saved_release, snapshot


def tone():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setparams((1, 2, 48000, 48000, "NONE", "NONE"))
        wav.writeframes(b"".join(struct.pack("<h", round(4096 * math.cos(2 * math.pi * i / 96)))
                                for i in range(48000)))
    return buf.getvalue()


def measure(p):
    p.evaluate("""()=>{
        const original=AudioNode.prototype.connect;
        const meters=[];
        const start=AudioBufferSourceNode.prototype.start;
        window.starts=[];
        AudioBufferSourceNode.prototype.start=function(when,offset){
            starts.push({delay:when-this.context.currentTime,offset});
            return start.apply(this,arguments);
        };
        AudioNode.prototype.connect=function(to,...rest){
            if(to===this.context.destination){
                meters.length=0;
                const split=this.context.createChannelSplitter(2);
                original.call(this,split);
                for(let i=0;i<2;i++){
                    const meter=this.context.createAnalyser();meter.fftSize=1024;
                    original.call(split,meter,i);meters.push(meter);
                }
            }
            return original.call(this,to,...rest);
        };
        window.level=()=>meters.map(m=>{
            const samples=new Float32Array(m.fftSize);m.getFloatTimeDomainData(samples);
            return Math.max(...samples);
        });
    }""")


def blank(root):
    path = root / "blank.json"
    js = """import {blankProject} from './project-settings.mjs';const m=blankProject('音效',120,100);
    m.source.svg.push(['circle',{id:'lamp',cx:'60',cy:'50',r:'25',fill:'#d58528'}]);
    console.log(JSON.stringify(m));"""
    path.write_bytes(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=HERE))
    pack(path, root / "editor.html", "editor")


class SoundTest(unittest.TestCase):
    def test_wav(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
            root = Path(tmp)
            blank(root)
            p = open_page(browser, root / "editor.html", (1366, 930), False)
            p.set_default_timeout(6000)
            p.get_by_text("洋葱皮、骨端轨迹与声音对帧", exact=True).click()
            panel = p.locator("details[data-sound]")
            panel.locator("summary").click()
            p.evaluate("void studio.seek(.25)")
            panel.locator("[data-file]").set_input_files(dict(name="木板.wav", mimeType="audio/wav", buffer=tone()))
            panel.locator("[data-name]").fill("deck")
            panel.locator("[data-insert]").click()
            p.wait_for_function("studio.snapshot().revision===1")
            self.assertEqual(p.evaluate("studio.snapshot().rig.parameters"), {})
            self.assertEqual(p.evaluate("studio.snapshot().animation.clips[0].tracks"), {})
            self.assertEqual(p.evaluate("studio.snapshot().animation.layers[0].start"), .25)
            panel.locator("[data-volume]").fill("1.5")
            panel.locator("[data-pan]").fill(".5")
            panel.locator("[data-update]").click()
            snapshot(p, "sound")
            pcm = p.evaluate("""async()=>{
                const wav=await studio.exportMedia({format:'wav',start:.25,end:1.25});
                const d=new DataView(await wav.arrayBuffer());return [d.getInt16(44,true),d.getInt16(46,true)];
            }""")
            self.assertEqual(pcm, [3072, 6144])
            measure(p)
            p.evaluate("studio.play()")
            p.wait_for_function("studio.audioState().voices.length===1&&level()[1]>.15")
            left, right = p.evaluate("level()")
            p.evaluate("studio.pause()")
            self.assertAlmostEqual(left * 2, right, places=4)
            self.assertEqual(p.evaluate("studio.audioState().voices.length"), 0)
            # Stop the transport synchronously before a drawing frame arrives.
            state = p.evaluate("""()=>{
                starts.length=0;studio.seek(.125);studio.play();
                const queued=studio.audioState();studio.pause();
                return {queued,stopped:studio.audioState(),starts};
            }""")
            self.assertEqual(state['queued']['scheduled'], 1)
            self.assertEqual(state['queued']['voices'], [])
            self.assertEqual(state['stopped']['scheduled'], 0)
            self.assertEqual(state['stopped']['voices'], [])
            self.assertEqual(len(state['starts']), 1)
            self.assertEqual(state['starts'][0]['offset'], 0)
            self.assertGreater(state['starts'][0]['delay'], .09)
            self.assertLessEqual(state['starts'][0]['delay'], .126)
            panel.locator("[data-muted]").check()
            panel.locator("[data-update]").click()
            p.evaluate("studio.seek(.55);studio.play()")
            p.wait_for_function("studio.audioState().elapsed>.61")
            self.assertEqual(p.evaluate("studio.audioState().voices.length"), 0)
            p.evaluate("studio.pause()")
            p.locator("#undo").click()
            saved_release(p, root, clean=False)
            measure(p)
            p.evaluate("svgLive2D.seek(.48)")
            p.locator("#sound").click()
            p.wait_for_function("svgLive2D.audioState().voices.length===1&&level()[1]>.15")
            left, right = p.evaluate("level()")
            self.assertAlmostEqual(left * 2, right, places=4)
            p.evaluate("svgLive2D.dispose()")


if __name__ == "__main__":
    unittest.main()
