"""Reopen a reversed physics shot and put the editable actor back into the same film."""
import base64
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from PIL import Image

from observe import HERE, browser_for, pack, sync_playwright
from scene_render import frame_source, open_scene_page, READ_BLOB


def rgba(png):
    with Image.open(BytesIO(png)) as image:
        return sha256(image.convert('RGBA').tobytes()).digest()


def play(browser, html, transparent=True):
    page = open_scene_page(browser, html)
    try:
        frame = frame_source(page, transparent, not transparent, 1, None)
        return [rgba(frame(i)) for i in range(page.evaluate('sceneDesk.info().frames'))]
    finally:
        page.close()


def scene(folder, request, *outputs):
    inline = isinstance(request, dict)
    result = subprocess.run(['node', HERE/'cli.mjs', 'scene-plan', '-' if inline else request, *outputs],
                            cwd=folder, input=json.dumps(request) if inline else None,
                            capture_output=True, encoding='utf8')
    if result.returncode:
        raise ValueError(result.stderr[:500])
    return json.loads(result.stdout)


class InstanceFrames(unittest.TestCase):
    def test_reopen_and_reinsert(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        film = folder/'film.html'
        summary = scene(folder, HERE/'examples/scene-instance/plan.json', 'film.json',
                        '--model', 'library.json', '--instance', 'actor.json',
                        '--html', film, '--sheet', 'one.png')
        self.assertEqual(summary['sheetFrames'], [22])
        self.assertTrue((folder/'one.png').is_file())
        scene(folder, {'source':'film.json','models':{'free':'library.json'},
                       'edits':[{'shot':1,'actor':0,'clip':''}]}, '--html', 'library.html')
        scene(folder, {'source':'film.json','edits':[
            {'shot':1,'actor':0,'fork':'repeat','instance':'actor.json'}]}, '--html', 'actor.html')
        editor = folder/'editor.html'
        pack(folder/'actor.json', editor, 'editor')

        with sync_playwright() as api, browser_for(api) as browser:
            expected = play(browser, film)
            self.assertEqual(len(expected), 37)
            self.assertEqual(play(browser, folder/'actor.html'), expected)
            wrong = play(browser, folder/'library.html')
            self.assertEqual(wrong[:13], expected[:13])
            self.assertNotEqual(wrong[22], expected[22])
            self.assertNotEqual(wrong[29], expected[29])  # The layer has ended, the ribbon still swings.

            page = browser.new_page(offline=True)
            for frame in [22, 29, 24]:
                page.goto(film.as_uri()+'?frame='+str(frame))
                page.wait_for_function('!!window.sceneDesk')
                shown = page.evaluate('sceneDesk.observe()')
                self.assertEqual(shown['frame'], frame)
                self.assertEqual(rgba(frame_source(page, True, False, 1, None)(frame)), expected[frame])
                actor = shown['actors'][0]
                # The first opening relies on the stored workspace alone.
                page.goto(editor.as_uri()+('' if frame == 22 else '?time='+str(actor['time'])))
                page.wait_for_function('!!window.studio')
                workspace = page.evaluate('studio.snapshot().workspace')
                self.assertEqual((workspace['time'], workspace['mode'], workspace['playing']),
                                 (actor['time'], 'animation', False))
                self.assertEqual(page.evaluate('studio.observe().modeling.bones'), actor['bones'])
                if frame >= 24:  # Outside the dissolve the actor fills the scene at 1:1.
                    png = page.evaluate(f"({READ_BLOB})(studio.exportMedia({{format:'png',width:240,height:190}}))")
                    self.assertEqual(rgba(base64.b64decode(png)), expected[frame])
            self.check_editor_save(page, folder)
            page.close()

    def check_editor_save(self, page, folder):
        page.evaluate("studio.dispatch({op:'motion-layer',id:'scene',clip:'flip',weight:.45})")
        edited = page.evaluate('studio.observe().modeling.bones')
        with page.expect_download() as saved:
            page.locator('#save').click()
        saved.value.save_as(folder/'manual.json')
        scene(folder, {'source':'film.json','edits':[
            {'shot':1,'actor':0,'fork':'manual','instance':'manual.json'}]}, '--html', 'manual.html')
        page.goto((folder/'manual.html').as_uri()+'?frame=24')
        page.wait_for_function('!!window.sceneDesk')
        self.assertEqual(page.evaluate('sceneDesk.observe().actors[0].bones'), edited)

    def test_edit_one_shared_appearance(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        folder = Path(tmp.name)
        scene(folder, HERE/'examples/scene-instance/plan.json', 'film.json')
        focus = {'shot':1, 'actor':0, 'absolute':22}
        shared = {'source':'film.json', 'focus':focus, 'groups':{'night':'#152435'},
                  'shots':[{'frames':12, 'actors':['free']}],
                  'edits':[{'shot':1, 'background':'night', 'frame':11, 'x':116, 'angle':2,
                            'scale':1.04, 'captions':[{'start':4, 'end':19, 'text':'松开'}]}]}
        seen = scene(folder, shared, 'shared.json', '--html', 'shared.html', '--instance', 'actor.json')
        request = {'paint':[{'id':'gem', 'attrs':{'fill':'#33ddff'}}],
                   'ops':[{'op':'motion-layer','id':'scene','clip':'flip','weight':.6}],
                   'times':[seen['focus']['time'], .8903333333333333]}
        result = subprocess.run(['node', HERE/'cli.mjs', 'ai', 'actor.json', 'do', '-',
                                 '--out', 'fixed.json', '--sheet', 'repair.png', '--brief'],
                                cwd=folder, input=json.dumps(request), capture_output=True, encoding='utf8')
        self.assertEqual(result.returncode, 0, result.stderr[:400])
        self.assertTrue((folder/'repair.png').is_file())
        install = {'shot':1, 'actor':0, 'fork':'repair', 'instance':'fixed.json'}
        back = scene(folder, {'source':'shared.json', 'edits':[install], 'focus':focus},
                     'back.json', '--html', 'back.html', '--model', 'after.json', '--instance', 'reopen.json')
        self.assertEqual(back['focus']['time'], seen['focus']['time'])
        reopened = json.loads((folder/'reopen.json').read_bytes())
        original = json.loads((folder/'fixed.json').read_bytes())
        self.assertEqual(reopened['animation'], original['animation'])
        self.assertEqual([layer['weight'] for layer in reopened['animation']['layers']], [.6])
        self.assertEqual(reopened['workspace']['sceneInstance']['model'], 'repair')
        installed = json.loads((folder/'after.json').read_bytes())
        self.assertEqual(installed['history']['cursor'], 1)
        self.assertEqual(installed['source'], original['source'])
        self.assertNotIn('workspace', installed)

        with sync_playwright() as api, browser_for(api) as browser:
            before = play(browser, folder/'shared.html', False)
            after = play(browser, folder/'back.html', False)
            self.assertEqual(len(before), 49)
            self.assertEqual(len(after), len(before))
            changed = [i for i, pair in enumerate(zip(before, after)) if pair[0] != pair[1]]
            self.assertEqual(changed, list(range(13, 37)))


if __name__ == '__main__':
    unittest.main()
