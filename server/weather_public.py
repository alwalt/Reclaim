"""Serve the published forecast and card snapshot. No library or credentials required."""
from ipaddress import ip_address, ip_network
from pathlib import Path
from fastapi import FastAPI, Request, Response
import runtime
import network
import hashlib
import json
import time

SNAPSHOT = Path("/var/cache/reclaim-weather/weather.json")
NETWORKS = runtime.DISPLAY
app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
app.router.redirect_slashes = False


def allowed(address):
    try:
        return any(ip_address(address) in network for network in NETWORKS)
    except ValueError:
        return False


@app.get("/weather")
def forecast(request: Request):
    if not request.client or not allowed(request.client.host):
        return Response(status_code=403)
    try:
        raw = SNAPSHOT.read_bytes()
        payload=json.loads(raw)
        if payload.get("deployment")!=runtime.WEATHER_ID:
            return Response(status_code=503)
        if not payload.get("enabled",True):
            return Response(status_code=404)
        fetched = payload["feeds"]["forecast"]["fetched"]
        if time.time() - fetched >= 86400:
            return Response(status_code=503)
    except (OSError, ValueError, KeyError, TypeError):
        return Response(status_code=503)
    return Response(raw, media_type="application/json", headers={
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    })


DISPLAY = Path("/var/cache/reclaim-display/cards.json")


@app.get("/cards")
def cards(request: Request, highlights: bool = True, known: str = "", profile: str = "all"):
    if not request.client or not allowed(request.client.host):
        return Response(status_code=403)
    try:
        data = json.loads(DISPLAY.read_bytes())
        if data.get("deployment")!=runtime.DISPLAY_ID:
            return Response(status_code=503)
        if time.time() - data["generated"] > 86400:
            return Response(status_code=503)
        data.pop("started_ns",None)
        profiles=data.get("profiles",[])
        data["profiles"]=[{"id":"all","name":"All shared"}]+[
            {"id":p["id"],"name":p["name"]} for p in profiles]
        data["profile"]=profile
        if profile!="all":
            selected=next((p for p in profiles if p["id"]==profile),None)
            if selected is None:
                return Response(json.dumps({"profiles":data["profiles"]}),status_code=404,
                                media_type="application/json",headers={"Cache-Control":"no-store"})
            kinds=selected["sources"]
            data["cards"]=[card for card in data["cards"] if card["kind"] in kinds]
            policy=data["policy"]
            policy["weather"]=policy["weather"] and "weather" in kinds
            active={card["kind"] for card in data["cards"]}
            if policy["weather"]:
                active.add("weather")
            if not any(policy["weights"].get(k) for k in active):
                policy["mix"]="interleave"
        if not highlights:
            data["cards"] = [row for row in data["cards"] if row["kind"] != "highlight"]
    except (OSError, ValueError, KeyError, TypeError):
        return Response(status_code=503)
    # Only advertise the port. The browser supplies the trusted feed host.
    data["userscript_version"]="@@VERSION@@"
    data["dashboard_port"]=network.current["port"]
    version=hashlib.sha256(json.dumps({k:v for k,v in data.items() if k!="generated"},
                                      sort_keys=True).encode()).hexdigest()[:20]
    if known==version:
        return Response(status_code=204,headers={"Cache-Control":"no-store"})
    data["version"]=version
    return Response(json.dumps(data), media_type="application/json", headers={
        "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff",
    })


@app.get("/preview")
def preview(request: Request):
    if not request.client or not allowed(request.client.host):
        return Response(status_code=403)
    return Response(Path(__file__).with_name("preview.html").read_bytes(), media_type="text/html",
                    headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
                             "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})
