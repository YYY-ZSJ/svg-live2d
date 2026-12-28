"""Verify pinned third-party display data and run the official Spine reader in a temporary directory."""
import argparse
import base64
import hashlib
import io
import json
import subprocess
import tarfile
import tempfile
import urllib.request
from pathlib import Path
from xml.etree import ElementTree as ET

from import_svg import import_project

HERE = Path(__file__).resolve().parent
HIYORI = "https://raw.githubusercontent.com/Live2D/CubismWebSamples/b1de66b0b1f1cb881d95fb6158622aeb6a2827bd/Samples/Resources/Hiyori/Hiyori.cdi3.json"
COIN = "https://raw.githubusercontent.com/EsotericSoftware/spine-runtimes/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/examples/coin/export/coin-pro.json"
SDK = "https://registry.npmjs.org/@esotericsoftware/spine-core/-/spine-core-4.2.22.tgz"
SDK_SHA512 = "/VFZ5NwHm3ZEpUK7/PR+7TUMfh6R+ZqmUF529pCfz0fQnX98ILtSlo1HZBBLmFuRrIkPEszxuC94uwhkj/IKJA=="


def asset(url, name, digest, local):
    data = (local / name).read_bytes() if local else urllib.request.urlopen(url, timeout=45).read()
    actual = (hashlib.sha256(data).hexdigest() if len(digest) == 64 else
              base64.b64encode(hashlib.sha512(data).digest()).decode("ascii"))
    if actual != digest:
        raise ValueError("fixture digest mismatch " + name)
    return data


def edit_boundary(source,converted,write):
    m=json.loads(converted.read_bytes())
    point=next(a for a in m["rig"]["attachments"] if a["kind"]=="point")
    point.update(point=[19,7],angle=-6)
    track=next(r for r in m["animation"]["propertyTracks"] if r["kind"]=="bounds" and "cut" in r["target"])
    key=next(k for k in track["keys"] if k[0]==.25)
    key[1][0]=[2,-5]
    commands=[{"op":"attachment.set","value":point},{"op":"property-key","id":track["id"],"time":.25,"value":key[1]}]
    subprocess.run(["node",HERE/"cli.mjs","apply",converted,"-"],check=True,stdout=subprocess.DEVNULL,
                   input=json.dumps({"op":"batch","commands":commands}).encode())
    expected=json.loads(source.read_bytes())
    expected["skins"][0]["attachments"]["end"]["pin"].update(x=19,y=-7,rotation=6)
    expected["animations"]["guard"]["attachments"]["default"]["cut"]["blade"]["deform"][1].update(offset=0,vertices=[2,5,4,0,4])
    return write("edited.json",expected)


def run(work, local):
    d = json.loads(asset(HIYORI, "hiyori.json", "0fc3fc76b7a68136056c8832c930c8af9f93899f359eded7349b481ea2342d03", local))
    spine = json.loads(asset(COIN, "coin.json", "cc9b13d9a2fc4af455dac45c538ced90713939696433bf87b564b60d39f16008", local))
    sdk = asset(SDK, "spine-core.tgz", SDK_SHA512, local)
    with tarfile.open(fileobj=io.BytesIO(sdk), mode="r:gz") as archive:
        archive.extractall(work, filter="data")

    def write(name, value):
        file = work / name
        file.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
        return file

    src = work / "references.svg"
    root = ET.Element("svg", xmlns="http://www.w3.org/2000/svg", viewBox="0 0 512 512", id="art")
    mappings = {}
    for slot, choices in spine["skins"][0]["attachments"].items():
        for key, rec in choices.items():
            if rec.get("type", "region") == "region":
                target = "region-" + str(len(root))
                ET.SubElement(root, "rect", id=target, width="1", height="1")
                mappings.setdefault(slot, {})[key] = target
    ET.ElementTree(root).write(src, encoding="utf-8")
    project = write("start.json", import_project(src))

    def cli(*args):
        output = subprocess.check_output(["node", HERE / "interop-cli.mjs", *args], encoding="utf-8")
        return json.loads(output)

    converted, exported = work / "native.json", work / "external.json"
    cdi = cli("import", "cubism-cdi3", project, write("hiyori.json", d), converted)
    cli("export", "cubism-cdi3", converted, exported)
    assert json.loads(exported.read_text(encoding="utf-8")) == d
    report = cli("import", "spine-4.2", project, write("coin.json", spine), converted, write("options.json", {"attachments": mappings}))
    assert not report["losses"], report
    assert tuple(report[k] for k in ("slots", "geometry", "projections", "tints", "orders")) == (6, 2, 4, 11, 1)
    back = cli("export", "spine-4.2", converted, exported)
    assert len(back["losses"]) == 1 and back["losses"][0].startswith("JSON 引用外部图集"), back
    compared = subprocess.check_output(["node", HERE / "interop-reader-check.mjs", work / "package/dist/iife/spine-core.js", converted, exported, work / 'coin.json'], encoding="utf-8")
    def shape_case(name,edited=False):
        source=HERE/f"test_interop_{name}.json"
        facts=cli("import","spine-4.2",project,source,converted,write("mapping.json", {"origin":[47,86]}))
        assert not facts["losses"], facts
        if name=="affine":
            assert facts["projections"]==7
        if name=="bounds":
            assert facts["bounds"]==2 and facts["geometry"]==4
        if edited:
            source=edit_boundary(source,converted,write)
        back=cli("export","spine-4.2",converted,exported)
        assert back["losses"]==(["guard 的同名片段变形被当前主时间轴替代"] if edited else []),back
        result=subprocess.check_output(["node",HERE/"interop-reader-check.mjs",work/"package/dist/iife/spine-core.js",converted,exported,source],encoding="utf-8")
        return json.loads(result)
    affine_result=shape_case("affine")
    bounds_result=shape_case("bounds")
    revised=shape_case("bounds",True)
    event_input=write("events-source.json",{"skeleton":{"spine":"4.2.22"},"bones":[{"name":"root"}],
        "events":{"swish":{"audio":"audio/cloth.ogg","int":4,"float":.25,"string":"silk","volume":.6,"balance":.25},"quiet":{}},
        "animations":{"cloth":{"events":[{"name":"swish"},{"time":.25,"name":"quiet"},{"time":.25,"name":"swish","volume":.5,"balance":-.25},
                                         {"time":.5,"name":"swish","int":6,"float":1.5,"string":"linen"}]}}})
    cli("import","spine-4.2",project,event_input,converted);cli("export","spine-4.2",converted,exported)
    event_result=subprocess.check_output(["node",HERE/"interop-reader-events.mjs",work/"package/dist/iife/spine-core.js",event_input,converted,exported],encoding="utf-8")
    return {"hiyori": {"parameters": cdi["parameters"], "pendingRanges": len(cdi["requiresRanges"]),
                       "groups": len(d["ParameterGroups"]), "parts": len(d["Parts"]), "metadataEqual": True},
            "coin": report, "exported": back, "reader": json.loads(compared), "affine":affine_result,"bounds":bounds_result,"edited":revised, "events":json.loads(event_result)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--online", action="store_true")
    source.add_argument("--assets", type=Path, help="folder containing hash-verified hiyori.json, coin.json and spine-core.tgz")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        print(json.dumps(run(Path(tmp), args.assets), ensure_ascii=False, indent=2))
