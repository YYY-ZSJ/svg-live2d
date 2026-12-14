"""用固定的官方 Spine 读取器复核一个或多个成品 ZIP。"""
import argparse
import io
import json
from pathlib import Path
import subprocess
import tarfile
import tempfile
from zipfile import ZipFile

from PIL import Image
from test_interop_official import SDK, SDK_SHA512, asset


READER = Path(__file__).with_name("spine-package-reader.mjs")


def read_package(path):
    with ZipFile(path) as archive:
        files = archive.namelist()
        if len(files) != len(set(files)):
            raise ValueError(f"{path} 含重复文件名")
        pages = {}
        for name in files:
            if name.startswith("images/") and name.endswith(".png"):
                with archive.open(name) as stream, Image.open(stream, formats=["PNG"]) as image:
                    pages[name] = image.size
                    image.verify()
        return dict(pages=pages, atlas=archive.read("skeleton.atlas").decode("utf-8-sig"),
                    skeleton=json.loads(archive.read("skeleton.json")),
                    manifest=json.loads(archive.read("manifest.json")))


def reference(project, tmp, manifest):
    from observe import browser_for, open_page, pack, sync_playwright
    if manifest["mode"] != "rig":
        raise ValueError("--project 仅用于骨架包对照")
    html = tmp / "reference.html"
    pack(project, html)
    with sync_playwright() as api, browser_for(api) as browser:
        page = open_page(browser, html, (manifest["width"], manifest["height"]))
        return page.evaluate("""async spec=>{
          const {openExportFrame}=await import('studio/export-frame.mjs');
          const model=studio.snapshot(),frame=await openExportFrame(model,spec);
          try {
            const stage=new DOMMatrix([1,0,0,-1,-spec.width/2,spec.height/2]).multiply(frame.svg.getScreenCTM());
            return spec.frames.map(f=>{
              const {bones,meshes}=frame.render(spec.start+f.time,undefined,true).modeling;
              const world={},points={};
              for(const [id,local] of Object.entries(bones)){
                const m=stage.multiply(new DOMMatrix(local)).scale(1,-1);
                world[id]=[m.a,m.b,m.c,m.d,m.e,m.f];
              }
              for(const {slot,target,mesh} of spec.layers)if(mesh){
                points[slot]=meshes[target].surfaceMap.svg.map(([x,y])=>{
                  const p=stage.transformPoint({x,y});return [p.x,p.y];
                });
              }
              let order;
              if(model.rig.orders?.length){
                const byElement=new Map(spec.layers.map(l=>[l.objects[0]??l.target,l.slot]));
                const slots=Array.from(frame.svg.querySelectorAll('[id]'),n=>byElement.get(n.id)).filter(Boolean);
                if(slots.length===spec.layers.length)order=slots;
              }
              return {world,points,order};
            });
          } finally {frame.close();}
        }""", manifest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--online", action="store_true")
    source.add_argument("--assets", type=Path, help="包含固定版本 spine-core.tgz 的目录")
    parser.add_argument("--project", type=Path, help="用原始 .svgrig.json 逐帧对照骨架和网格坐标")
    parser.add_argument("packages", type=Path, nargs="+")
    args = parser.parse_args()
    sdk = asset(SDK, "spine-core.tgz", SDK_SHA512, args.assets)
    with tempfile.TemporaryDirectory() as tmp:
        js = Path(tmp) / "spine-core.js"
        with tarfile.open(fileobj=io.BytesIO(sdk), mode="r:gz") as archive:
            js.write_bytes(archive.extractfile("package/dist/iife/spine-core.js").read())
        for path in args.packages:
            package = read_package(path)
            if args.project:
                package["reference"] = reference(args.project, Path(tmp), package["manifest"])
            result = subprocess.check_output(["node", READER, js], encoding="utf-8",
                                             input=json.dumps(package))
            print(json.dumps(dict(package=path.name, **json.loads(result)), ensure_ascii=False))


if __name__ == "__main__":
    main()
