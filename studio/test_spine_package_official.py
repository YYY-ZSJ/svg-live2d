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
            const toStage=new DOMMatrix([1,0,0,-1,-spec.width/2,spec.height/2]);
            const root=frame.svg.getScreenCTM(),stage=toStage.multiply(root);
            // Independent check against the browser's material <use> transforms.
            function outer(el,mesh,point){
              const p=point.matrixTransform(el.getScreenCTM().inverse());
              const {source,triangles}=mesh.surfaceMap;
              const hit=triangles.findIndex(face=>{
                const signs=face.map((i,k)=>{
                  const [x,y]=source[i],[u,v]=source[face[(k+1)%3]];
                  return (u-x)*(p.y-y)-(v-y)*(p.x-x);
                });
                return signs.every(d=>d>=-1e-4)||signs.every(d=>d<=1e-4);
              });
              const tiles=frame.svg.querySelectorAll('[data-model-triangle="'+CSS.escape(el.id)+'"]');
              if(hit<0||!tiles[hit])throw Error('缺少父网格实际绘制面 '+el.id);
              return p.matrixTransform(el.getScreenCTM()).matrixTransform(el.parentElement.getScreenCTM().inverse())
                .matrixTransform(tiles[hit].querySelector('use').getScreenCTM());
            }
            return spec.frames.map(f=>{
              const {bones,meshes}=frame.render(spec.start+f.time,undefined,true).modeling;
              const world={},points={};
              for(const [id,local] of Object.entries(bones)){
                const m=stage.multiply(new DOMMatrix(local)).scale(1,-1);
                world[id]=[m.a,m.b,m.c,m.d,m.e,m.f];
              }
              for(const {slot,target,mesh,surface=target,splits=[],embedded} of spec.layers)if(mesh){
                const owner=frame.svg.getElementById(embedded?target:surface);
                const vertices=[...embedded??meshes[surface].surfaceMap.svg];
                for(const [a,b] of splits)vertices.push(vertices[a].map((x,k)=>(x+vertices[b][k])/2));
                points[slot]=vertices.map(([x,y])=>{
                  let p=new DOMPoint(x,y).matrixTransform(embedded?owner.getScreenCTM():root);
                  for(let el=owner.parentElement;el&&el!==frame.svg;el=el.parentElement){
                    const parent=meshes[el.id];
                    if(parent&&!parent.affine)p=outer(el,parent,p);
                  }
                  p=p.matrixTransform(toStage);return [p.x,p.y];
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
