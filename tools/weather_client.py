"""Show Reclaim's public weather data without exposing API credentials."""
import json
from pathlib import Path


def preview(data):
    script = (Path(__file__).resolve().parents[1]/"browser"/"Reclaim.user.js.template").read_text()
    render = script.split("// WEATHER VIEW START", 1)[1].split("// WEATHER VIEW END", 1)[0]
    payload = json.dumps(data, allow_nan=False).replace("<", "\\u003c")
    return """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reclaim · Local weather</title>
<style>
body{margin:0;background:#eaece6;color:#21342c;font:14px system-ui}
main{max-width:660px;margin:clamp(40px,14vh,150px) auto;padding:0 16px}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:22px;gap:10px}
h1{font:normal 32px Georgia;margin:0}select{font:inherit;color:inherit;background:transparent;border:1px solid #87978a;padding:7px;border-radius:4px}
p{font-size:12px;line-height:1.5}article.compact{max-width:330px;margin:auto}
@media(prefers-color-scheme:dark){body,select{background:#101915;color:#f6f2e7}}
</style><main><header><h1>Reclaim</h1><select aria-label="Layout">
<option value="editorial">Editorial</option><option value="compact">Compact</option></select></header>
<article></article><p>Weather snapshot · Configured location · Local time</p></main>
<script>""" + render + """
const data=""" + payload + """;
const layout=document.querySelector('select'), article=document.querySelector('article');
function draw(){
 const host=document.createElement('div');
 article.className=layout.value;
 article.replaceChildren(host);
 weatherView(host,data,layout.value);
}
layout.onchange=draw;draw();
</script></html>"""


def run(args, request):
    data = request("/v1/weather", role="reader")
    if args.preview:
        path = Path(__file__).resolve().parents[1]/"Weather.html"
        path.write_text(preview(data), encoding="utf-8")
        print(path)
    else:
        print(data["location"], str(data["current"]["temperature_2m"]) + " °"+data["unit"])
