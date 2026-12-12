"""Compare importer decisions, object-level SVG diagnostics, source recovery and offline CLI."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack

ART='''<?xml version="1.0" encoding="utf-8"?>
<?xml-stylesheet type="text/css" href="author-theme.css"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 65">
<style id="paint">@import "author-extras.css";
@media (min-width:100px){.shape{transform:translateX(2px)}}
.shape:hover{fill:blue} tspan[id]{stroke:none}
@font-face{font-family:Logo;src:local("Arial")}
.label{--sample:"url(nothing.png)";fill:teal} /* url(not-a-file.png) */
</style><rect id="part" class="shape" x="8" y="9" width="25" height="15"/>
<svg id="box" x="30" y="10" width="15" height="15" viewBox="0 0 10 10"><circle cx="5" cy="4" r="3"/></svg>
<text id="label" class="label" x="8" y="42">原<tspan>画</tspan><tspan id="native-tspan-1">！</tspan></text>
<use id="missing" href="#unavailable"/><use id="outside" href="parts.svg#leaf"/></svg>'''
class DiagnosticsTests(unittest.TestCase):
    def test_css_viewport_unsupported_nodes_and_sources_survive_both_importers(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);svg=work/'source.svg';svg.write_text(ART,encoding='utf8')
            m=import_project(svg);p=work/'art.json';p.write_text(json.dumps(m),encoding='utf8')
            cli=lambda f:json.loads(subprocess.check_output(['node',str(HERE/'cli.mjs'),'diagnostics',str(f)],encoding='utf8'))
            report=cli(p);html=work/'editor.html';pack(p,html,'editor')
            page=open_page(browser,html,(1200,800),False);page.set_default_timeout(7000)
            page.locator('#file').set_input_files(svg);page.wait_for_function("document.getElementById('msg').textContent.includes('xml-stylesheet')")
            self.assertEqual(page.evaluate('studio.snapshot().source'),m['source'])
            self.assertEqual(page.evaluate('studio.diagnostics()'),report)  # existing JSON remains inspectable
            bycode={i['code']:i for i in report['issues']}
            for name,owner in [('css-driven-geometry','part'),('missing-reference','missing'),('external-instance','outside'),
                               ('stateful-selector','paint'),('conditional-style','paint'),('nested-viewport','box'),
                               ('mixed-text','label'),('external-stylesheet','paint'),('font-face','paint')]:
                self.assertEqual(bycode[name]['id'],owner);self.assertIn('/svg',bycode[name]['path'])
            self.assertEqual(bycode['stylesheet-pi']['uri'],'author-theme.css')
            self.assertFalse(any('not-a-file' in str(v) or 'nothing.png' in str(v) for v in report['issues']))
            page.evaluate("studio.dispatch({op:'text',id:'native-tspan-2',value:'改'})")
            self.assertIn('>改</tspan>',page.evaluate('studio.source()'))
            page.get_by_text('工程与画幅',exact=True).click()
            page.get_by_role('button',name='检查纯矢量母版').click()
            self.assertTrue(page.locator('li').filter(has_text='#outside · 图形依赖文件外的资源').is_visible())
            page.get_by_role('button',name='检查当前 SVG 的编辑与回放限制').click()
            self.assertTrue(page.get_by_text('part · 定位或形状受 CSS 控制',exact=False).is_visible())
            with page.expect_download() as dl:page.locator('#save').evaluate('el=>el.click()')
            saved=work/'saved.json';dl.value.save_as(saved)
            self.assertEqual(page.evaluate('studio.diagnostics()'),cli(saved))
            state=page.evaluate('studio.source()')
            forbidden=work/'unsupported.svg';forbidden.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 6"><g><foreignObject id="html-label"/></g></svg>',encoding='utf8')
            with self.assertRaisesRegex(ValueError,'html-label'):import_project(forbidden)
            page.locator('#file').set_input_files(forbidden);page.wait_for_function("document.getElementById('msg').textContent.includes('html-label')")
            self.assertEqual(page.evaluate('studio.source()'),state)
            self.assertEqual(page.evaluate('studio.snapshot().source.name'),'source.svg')
            clean=work/'clean.svg'
            clean.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 6"><path id="ink" d="M0 0h3v2z"/></svg>',encoding='utf8')
            page.locator('#file').set_input_files(clean)
            page.wait_for_function("studio.snapshot().source.name==='clean.svg'")
            self.assertEqual(page.evaluate('studio.snapshot().source'),import_project(clean)['source'])
            draft=work/'draft.svg'
            draft.write_text(clean.read_text(encoding='utf8').replace('<svg ','<svg data-svg-live2d-draft="pixel-cell" '),encoding='utf8')
            page.locator('#file').set_input_files(draft)
            page.wait_for_function("studio.snapshot().source.name==='draft.svg'")
            page.evaluate("studio.dispatch({op:'style',id:'ink',name:'fill',value:'#1267ab'})")
            self.assertIn('#1267ab',page.evaluate('studio.source()'))
            page.get_by_role('button',name='检查纯矢量母版').click()
            self.assertTrue(page.locator('li').filter(has_text='分析草稿').is_visible())
            page.close()
            print(json.dumps({'matchingIssues':len(report['issues']),'assignedTspan':'native-tspan-2','blockedElement':'html-label'}))

if __name__=='__main__':unittest.main()
