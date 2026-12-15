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
import configure

root = configure.ROOT
src = root/"extension"
manifest = json.loads((src/"manifest.json").read_text())
version = manifest["version"]


def client():
    template = (root/"browser/Reclaim.user.js.template").read_text()
    blocks = dict(re.findall(r'^// @shared (\w+)\n(.*?)^// @end \1$', template, re.M | re.S))
    text = (src/"client.js").read_text()
    text = re.sub(r'^// @include (\w+)$', lambda m: blocks.pop(m[1]), text, flags=re.M)
    assert not blocks
    data = dict(VERSION=version, RULE_DOMAIN=json.dumps(configure._DOMAIN.pattern),
                RULE_SELECTOR=json.dumps(configure._SELECTOR.pattern),
                PLACEMENT_RULES=json.dumps(configure.placement_rules(root/"rules"),separators=(",",":")))
    text = re.sub(r"@@([A-Z_]+)@@", lambda m:data[m[1]],text)
    text = text.replace("GM_getValue","readPref").replace("GM_setValue","writePref")
    text = text.replace("location.origin===feedOrigin&&location.pathname==='/preview'", "isPreview")
    text = text.replace("location.pathname!=='/preview'||location.origin!==feedOrigin","!isPreview")
    text = text.replace("Open Server → Test connection.","Open Library to check your sources.")
    text = text.replace("Check your profile and choose Preview → Sync now.","Open Library and choose Refresh now.")
    assert "GM_" not in text and "@@" not in text and "Tampermonkey" not in text
    return text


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
    for name in ["worker.js","sources.js","options.html","options.js","options.css"]:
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
    sample=(root/"server/preview.html").read_text().split("<footer>")[0]
    (out/"preview.html").write_text(sample.replace("Missing cards? Check that Reclaim is enabled and uses this feed address.","Opening your library…")+
        '<footer>Use Ctrl + Shift + Y for display preferences. <a href="options.html">Open library</a></footer>'
        '</article></main><script src="content.js"></script></body></html>')
    for size in manifest["icons"]:
        icon(int(size), out)
    archive=out.parent/f"Reclaim-{browser.title()}-{version}.zip"
    expected={"manifest.json","worker.js","sources.js","content.js","options.html","options.js","options.css",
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
