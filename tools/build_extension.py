"""Assemble the independent MV3 distribution from reviewed local sources."""
from pathlib import Path
import argparse
import hashlib
from html import escape
import json
import re
import zipfile
import shutil
from PIL import Image, ImageDraw
from tools.placement_rules import _DOMAIN, _SELECTOR, placement_rules

root = Path(__file__).resolve().parents[1]
src = root/"extension"
manifest = json.loads((src/"manifest.json").read_text())
version = manifest["version"]
STUDY = ("study.html", "study.css", "study-page.js", "study-card.js", "study.js", "import-worker.js")
VENDOR = {
    "fflate.js": "fflate/umd/index.js",
    "fzstd.js": "fzstd/umd/index.js",
    "sql-wasm-browser.js": "sql.js/dist/sql-wasm-browser.js",
    "sql-wasm-browser.wasm": "sql.js/dist/sql-wasm-browser.wasm",
    "fsrs.js": "ts-fsrs/dist/index.mjs",
    **{f"{pkg}-LICENSE.txt": f"{pkg}/LICENSE" for pkg in ("fflate","fzstd","sql.js","ts-fsrs")},
}


def client():
    code = (src / "client.js").read_text()
    marker = "// @placement-rules"
    if code.count(marker) != 1:
        raise ValueError("Expected one placement rules insertion point")
    rules = json.dumps(placement_rules(root / "rules"), separators=(",", ":"))
    declarations = [
        (src / "study-card.js").read_text(),
        (src / "appearance.js").read_text(),
        (src / "cosmetic.js").read_text().replace("export function cosmeticTarget", "function cosmeticTarget"),
        f"const placementRules={rules};",
        f"const domainPattern=new RegExp({json.dumps('^' + _DOMAIN.pattern + '$')});",
        f"const simplePattern=new RegExp({json.dumps('^' + _SELECTOR.pattern + '$')});",
    ]
    return code.replace(marker, "\n".join(declarations))


def icon(size, out):
    # An open book, drawn at 4x the largest icon size.
    im=Image.new("RGBA",(512,512))
    pen=ImageDraw.Draw(im)
    pen.rounded_rectangle((0,0,511,511),radius=124,fill="#173f35")
    for points,color in [([(72,122),(208,150),(242,179),(242,399),(195,372),(72,345)],"#fff8e6"),
                         ([(270,179),(304,150),(440,122),(440,345),(317,372),(270,399)],"#c9e5b0")]:
        pen.polygon(points,fill=color)
    pen.polygon([(343,102),(394,92),(394,235),(369,216),(343,247)],fill="#ec985e")
    im.resize((size,size),Image.Resampling.LANCZOS).save(out/f"icon{size}.png")


def build(browser="chrome"):
    firefox = browser == "firefox"
    out = root/"dist"/("Reclaim-Firefox" if firefox else "Reclaim")
    target = manifest.copy()
    if firefox:
        target.pop("minimum_chrome_version")
        target["background"] = {"scripts": ["worker.js"], "type": "module"}
        target["options_ui"] = {"page": target.pop("options_page"), "open_in_tab": True}
        target["browser_specific_settings"] = {"gecko": {
            "id": "reclaim@alwalt.github.io",
            "strict_min_version": "142.0",
            "data_collection_permissions": {
                "required": ["none"], "optional": ["authenticationInfo", "locationInfo"]
            }
        }}
    notices = ("LICENSE", "THIRD_PARTY_NOTICES.md")
    out.mkdir(parents=True,exist_ok=True)
    (out/"manifest.json").write_text(json.dumps(target, indent=2)+"\n")
    for name, path in VENDOR.items():
        shutil.copyfile(src/"node_modules"/path,out/name)
    for name in [*STUDY,"worker.js","sources.js","cosmetic.js","options.html","options.js","options.css","preview.html"]:
        if name in ("options.html", "study.html"):
            sidebar = (src/"sidebar.html").read_text()
            if name == "study.html":
                sidebar = sidebar.replace('data-tab="anki"', 'data-tab="anki" aria-current="page"')
            (out/name).write_text((src/name).read_text().replace("<!-- sidebar -->", sidebar))
        else:
            shutil.copyfile(src/name,out/name)
    for notice in notices:
        shutil.copyfile(root/notice, out/notice)
    policy = escape((root/"PRIVACY.md").read_text())
    policy = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", policy)
    policy = re.sub(r"\[([^]]+)\]\((https://github.com/alwalt/Reclaim/issues)\)", r'<a href="\2">\1</a>', policy)
    blocks = []
    for line in policy.splitlines():
        if line:
            tag = "h1" if line.startswith("# ") else "h2" if line.startswith("## ") else "p"
            blocks.append(f"<{tag}>{line.lstrip('# ')}</{tag}>")
    (out/"privacy.html").write_text(
        '<!doctype html><html lang="en"><meta charset="utf-8"><title>Reclaim · Privacy</title>'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<link href="options.css" rel="stylesheet"><main class="wrap">' + "".join(blocks) + '</main></html>')
    (out/"content.js").write_text(client())
    for size in manifest["icons"]:
        icon(int(size), out)
    archive=out.parent/f"Reclaim-{browser.title()}-{version}.zip"
    expected={*STUDY,*VENDOR,"manifest.json","worker.js","sources.js","cosmetic.js","content.js","options.html","options.js","options.css",
              "preview.html","privacy.html",*notices,*manifest["icons"].values()}
    if {p.name for p in out.iterdir()}-expected-{".DS_Store","_metadata"}:
        raise ValueError("Unexpected file in extension output directory")
    with zipfile.ZipFile(archive,"w") as z:
        for name in sorted(expected):
            z.writestr(zipfile.ZipInfo(name),(out/name).read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(archive) as packaged:
        for notice in notices:
            if packaged.read(notice) != (root/notice).read_bytes():
                raise ValueError(f"Packaged notice differs from {notice}")
    archive.with_suffix(".sha256").write_text(hashlib.sha256(archive.read_bytes()).hexdigest()+"  "+archive.name+"\n")
    print(out,archive,sep="\n")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=["chrome", "firefox"], default="chrome")
    build(parser.parse_args().browser)
