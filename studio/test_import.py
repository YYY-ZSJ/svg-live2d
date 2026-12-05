"""Independent round-trip check for static SVGs with nested transforms and paint resources."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import canvas_view, import_project
from observe import HERE, browser_for, open_page, pack, screenshot
from verify_head import diff, picture, raw_svg

FIXTURE = """<svg xmlns="http://www.w3.org/2000/svg" width="96px" height="64">
<defs><linearGradient id="paint"><stop stop-color="#ff0"/><stop offset="1" stop-color="#b24"/></linearGradient>
<pattern id="weave" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 0H8V8Z" fill="url(#paint)"/></pattern>
<clipPath id="window"><circle cx="34" cy="22" r="19"/></clipPath><mask id="cover"><rect width="60" height="40" fill="white"/><circle cx="20" cy="20" r="8"/></mask></defs>
<g id="group" transform="translate(8 6)" clip-path="url(#window)" mask="url(#cover)"><path id="p" fill="url(#weave)" stroke="#135" d="M1 2&#10;C11 1 53 4 59 3L58 42H1Z"/></g></svg>"""


class ImportTests(unittest.TestCase):
    def test_both_importers_share_ordered_namespace_and_prefixed_attributes(self):
        art='<svg z="3" xmlns:z="urn:zee" width="32" xmlns="http://www.w3.org/2000/svg" xmlns:a="urn:aye" height="32"><g z:n="1" fill="red" xmlns:m="urn:middle" a:n="2" xmlns:b="urn:bee"><path d="M0 0h2v2z"/></g></svg>'
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw,browser_for(pw) as browser:
            folder=Path(tmp);svg=folder/'namespaces.svg';svg.write_text(art,encoding='utf8')
            data=import_project(svg);data['title']='先载入 Python 工程';f=folder/'model.json';f.write_text(json.dumps(data),encoding='utf8')
            html=folder/'editor.html';pack(f,html,'editor');page=open_page(browser,html,(600,500),False)
            def identity():
                return page.evaluate("""()=>{const s=studio.snapshot().source.svg;return [studio.replayIdentity().sourceFingerprint,
                    Object.keys(s[1]),Object.keys(s[2][1]),s[2][1]['z:n'],s[2][1]['a:n']];}""")
            before=identity();page.locator('#file').set_input_files(svg)
            page.wait_for_function("studio.snapshot().title==='namespaces'")
            self.assertEqual(identity(),before)
            self.assertEqual(before[1],['xmlns','xmlns:a','xmlns:z','z','width','height','id'])
            self.assertEqual(before[2],['xmlns:b','xmlns:m','z:n','fill','a:n','id'])
            self.assertEqual(before[3:],['1','2'])
    def test_canvas(self):
        self.assertEqual(canvas_view({"width":"1in","height":"2cm"}),[0,0,96,2*96/2.54])
        with self.assertRaises(ValueError):canvas_view({"width":"100%"})
        with self.assertRaises(ValueError):canvas_view({"viewBox":"0 0 -1 2"})

    def test_static_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw, browser_for(pw) as browser:
            src=Path(tmp)/"art.svg";src.write_text(FIXTURE,encoding="utf8")
            doc=import_project(src);project=Path(tmp)/"art.json"
            project.write_text(json.dumps(doc),encoding="utf8")
            html=Path(tmp)/"art.html";pack(project,html,"editor")
            ref=raw_svg(browser.new_page(viewport={"width":96,"height":64}),src,doc["view"])
            page=open_page(browser,html,(96,64));self.assertEqual(diff(ref,picture(screenshot(page)))["max_rgb"],0)
            page.evaluate("studio.dispatch({op:'style',id:'p',name:'fill',value:'#232'})")
            self.assertGreater(diff(ref,picture(screenshot(page)))["pixels_gt2"],50)
            page.evaluate("studio.dispatch({op:'undo'})")
            self.assertEqual(diff(ref,picture(screenshot(page)))["max_rgb"],0)
            exported=Path(tmp)/"export.svg"
            subprocess.run(["node",str(HERE/"cli.mjs"),"svg",str(project),str(exported)],check=True,stdout=subprocess.DEVNULL)
            reopened=import_project(exported)
            self.assertEqual(doc["source"]["svg"],reopened["source"]["svg"])


if __name__=="__main__":
    unittest.main()
