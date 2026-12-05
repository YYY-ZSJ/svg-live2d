"""Compare authored CSS and a separately materialized equivalent under legacy rig controls."""
import json
import math
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright

from import_svg import import_project
from observe import browser_for, open_page, pack, screenshot
from verify_head import diff, picture, raw_svg
from test_modeling_browser import local_server, picture as modeling_picture


# The declaration form changes. The source geometry, setup pose, view and camera stay identical.
RULES = [
    ("g", ["stage","actor","hair","eye"], "opacity:.94"),
    (".layer > #actor", ["actor"], "transform:translate(5px,2px)"),
    ("#actor > path:first-of-type", ["face"], "fill:#edabb4;clip-path:url(#rounded);mask:url(#mask)"),
    (".layer #actor .hair > path", ["lock"], "fill:#284994"),
    (".eye > path + path", ["iris","lash"], "fill:#4c2d64"),
    (".eye > path:first-child", ["white"], "fill:#fffff3"),
    (".eye > .white ~ .lash", ["lash"], "fill:#886633"),
    (".layer > path.rod", ["rod"], "fill:#13865c;stroke:#343;stroke-width:1px"),
]
XML = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 80">
<defs><clipPath id="rounded"><ellipse cx="42" cy="35" rx="30" ry="25"/></clipPath>
<mask id="mask"><rect width="90" height="77" fill="white"/><circle cx="25" cy="44" r="5"/></mask></defs>
<g id="stage" class="layer"><g id="actor">
  <path id="face" d="M12 10H70V61H12Z"/>
  <g id="hair" class="hair"><path id="lock" d="M12 12 C21 10 25 23 32 35 Q9 27 12 12Z"/></g>
  <g id="eye" class="eye"><path id="white" class="white" d="M32 36 Q44 19 57 36 Q44 48 32 36Z"/>
    <path id="iris" d="M38 32Q42 26 47 32Q49 44 42 44Q36 43 38 32Z"/>
    <path id="lash" class="lash" d="M32 36 Q44 17 57 36 L56 36Q44 23 32 37Z"/></g></g>
  <path id="rod" class="rod" d="M65 54 L87 52 L83 58Z"/><use id="instance" href="#rod" x="25" y="10"/>
</g><use id="eye-instance" href="#eye" x="59" y="2"/></svg>"""
SIZE=(140,80)


def make_doc(root, name, stylesheet):
    xml = ET.fromstring(XML)
    ns = "{http://www.w3.org/2000/svg}"
    elements = {n.get("id"): n for n in xml.iter()}
    if stylesheet:
        style = ET.SubElement(xml,ns+"style")
        style.text = "\n".join(s+"{"+p+"}" for s,_,p in RULES)
    else:
        for _,ids,p in RULES:
            if ids==["rod"]:
                # Preserve the isolated use-shadow's intrinsic paint in the independent reference.
                ET.SubElement(xml,ns+"style").text="#stage #rod{"+p+"}"
                continue
            for target in ids:
                n=elements[target]
                n.set("style",n.get("style","")+p+";")
    ET.register_namespace("","http://www.w3.org/2000/svg")
    src = root/(name+".svg")
    ET.ElementTree(xml).write(src, encoding="utf-8")
    m = import_project(src)
    m["rig"].update({
        "parameters": {n:{"label":n,"min":0 if n=="blink" else -20,"max":1 if n=="blink" else 20} for n in ["yaw","pitch","roll","blink"]},
        "bone":{"members":["actor","rod"],"pivot":[32,32],"roll":"roll"},
        "projection":{"origin":[40,38],"yaw":"yaw","pitch":"pitch","focal":300},
        "surfaces":[{"id":"skin","targets":["face"],"center":[42,35],"depth":18,"slope":[0,0]},
                    {"id":"front","targets":["hair"],"center":[24,20],"depth":29,"slope":[0,0]}],
        "occlusion":[{"id":"front-over-skin","subject":"face","regionSurface":"skin","foregroundSurface":"front","foreground":"hair",
                      "region":[11,7,28,35],"driver":"yaw","direction":1,"start":2,"full":8}],
        "strands":[{"target":"hair","owner":"actor","root":[13,13],"tip":[32,35],"yawGain":.8,"pitchGain":.2}],
        "eyes":[{"surface":"skin","parameter":"blink","aperture":"white","members":{
            "white":["white"],"iris":["iris"],"light":[],"upper":["lash"],"lower":[],"brow":[]},
            "restUpper":[[32,36],[44,27],[57,36]],"closedAnchors":[[32,36,37],[44,27,38],[57,36,37]]}]})
    m["pose"]={k:0 for k in m["rig"]["parameters"]}
    project=root/(name+".json");project.write_text(json.dumps(m),encoding="utf-8")
    html=root/(name+".html");pack(project,html)
    return src,html


class LegacyAppearanceTests(unittest.TestCase):
    def test_structural_selectors_and_use(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            d=Path(tmp)
            raw,styled=make_doc(d,"rules",True)
            _,plain=make_doc(d,"literal",False)
            a,b=[open_page(browser,p,SIZE) for p in (styled,plain)]
            still=raw_svg(browser.new_page(viewport={"width":140,"height":80}),raw,[0,0,*SIZE])
            self.assertEqual(diff(still,picture(screenshot(a)))["max_rgb"],0)
            for pos in [{"blink":.4,"yaw":10,"pitch":-4,"roll":8},{"blink":1,"yaw":-15,"pitch":3,"roll":-8}]:
                for page in (a,b):page.evaluate("p=>studio.preview(p)",pos)
                im=picture(screenshot(a))
                self.assertGreater(diff(still,im)["pixels_gt2"],250)
                self.assertEqual(diff(im,picture(screenshot(b)))["max_rgb"],0)
                theta=math.radians(pos["roll"])
                x=(65+87+83)/3-32;y=(54+52+58)/3-32
                center=(round(32+25+math.cos(theta)*x-math.sin(theta)*y),round(32+10+math.sin(theta)*x+math.cos(theta)*y))
                self.assertLess(max(im.getpixel(center)),45)
            # Native <use> must follow the directly controlled source while preserving its own placement.
            self.assertGreater(diff(still.crop((88,55,138,79)),picture(screenshot(a)).crop((88,55,138,79)))["pixels_gt2"],15)
            a.evaluate("studio.preview({blink:0,yaw:0,pitch:0,roll:0})")
            self.assertEqual(diff(still,picture(screenshot(a)))["max_rgb"],0)
            self.assertNotIn("data-studio-selector",a.evaluate("studio.source()"))

    def test_mixed_legacy_and_nonlinear_material(self):
        with local_server() as url,sync_playwright() as api,browser_for(api) as browser:
            page=browser.new_page(viewport={"width":840,"height":650})
            page.goto(url)
            page.wait_for_function("!!window.test")
            page.evaluate("test.cascade();test.pose({bend:35,smile:1,wardrobe:1})")
            reference=modeling_picture(page)
            page.evaluate("""async()=>{const m=JSON.parse(test.save()),{mountDrawing}=await import('./runtime.mjs');
              m.rig.bone={roll:'turn',pivot:[0,0],members:['badge']};
              const drawing=mountDrawing(document.querySelector('#art'),m);
              drawing.draw({...m.pose,bend:35,smile:1,wardrobe:1});}""")
            self.assertEqual(diff(reference,modeling_picture(page))["max_rgb"],0)


if __name__ == "__main__":
    unittest.main()
