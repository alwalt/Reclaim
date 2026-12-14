"""Serve the published forecast and card snapshot. No library or credentials required."""
from ipaddress import ip_address, ip_network
from pathlib import Path
from fastapi import FastAPI, Request, Response
import runtime
import network
import hashlib
import random
from functools import lru_cache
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


@lru_cache(maxsize=1)
def published(path, inode, modified):
    # The publisher atomically replaces the file. Never mutate the cached projection.
    return json.loads(path.read_bytes())


@lru_cache(maxsize=4)
def shuffle_order(count, cycle):
    order = list(range(count))
    random.Random(f"reclaim-shuffle-{cycle}").shuffle(order)
    return order


@app.get("/cards")
def cards(request: Request, highlights: bool = True, known: str = "", profile: str = "all",
          page: int = -1, cycle: int = 0, library: str = "", placements: str = ""):
    if not request.client or not allowed(request.client.host):
        return Response(status_code=403)
    try:
        stamp = DISPLAY.stat()
        data = published(DISPLAY, stamp.st_ino, stamp.st_mtime_ns).copy()
        rules = data.pop("_placements", None)
        if placements:
            data["placement_version"] = rules["version"] if rules else "off"
        deck = data.pop("_deck", None)
        revision = data.pop("_library", None)
        data.pop("build", None)
        if "policy" in data:
            data["policy"] = data["policy"].copy()
        if page < -1 or page > 10000000 or not 0 <= cycle <= 2147483647:
            return Response(status_code=400)
        if data.get("deployment")!=runtime.DISPLAY_ID:
            return Response(status_code=503)
        if time.time() - data["generated"] > 86400:
            return Response(status_code=503)
        data.pop("started_ns",None)
        profiles=data.get("profiles",[])
        data["profiles"]=[{"id":"all","name":"All shared"}]+[
            {"id":p["id"],"name":p["name"]} for p in profiles]
        data["profile"]=profile
        include = highlights
        if profile!="all":
            selected=next((p for p in profiles if p["id"]==profile),None)
            if selected is None:
                return Response(json.dumps({"profiles":data["profiles"]}),status_code=404,
                                media_type="application/json",headers={"Cache-Control":"no-store"})
            kinds=selected["sources"]
            include = include and "highlight" in kinds
            data["cards"]=[card for card in data["cards"] if card["kind"] in kinds]
            policy=data["policy"]
            policy["weather"]=policy["weather"] and "weather" in kinds
            active={card["kind"] for card in data["cards"]}
            if policy["weather"]:
                active.add("weather")
            if not any(policy["weights"].get(k) for k in active):
                policy["mix"]="interleave"
        if include and page >= 0 and deck and revision:
            # Shuffle-aware clients receive a bounded page instead of the legacy batch.
            if library != revision or page * 20 >= len(deck):
                page = 0
            start = page * 20
            order = shuffle_order(len(deck), cycle)
            data["cards"] = [c for c in data["cards"] if c["kind"] != "highlight"]
            data["cards"].extend(deck[i] for i in order[start:start + 20])
            data["shuffle"] = dict(library=revision, page=page, cycle=cycle, total=len(deck))
        if not highlights:
            data["cards"] = [row for row in data["cards"] if row["kind"] != "highlight"]
    except (OSError, ValueError, KeyError, TypeError):
        return Response(status_code=503)
    # Only advertise the port. The browser supplies the trusted feed host.
    data["userscript_version"]="@@VERSION@@"
    data["dashboard_port"]=network.current["port"]
    version=hashlib.sha256(json.dumps({k:v for k,v in data.items() if k!="generated"},
                                      sort_keys=True).encode()).hexdigest()[:20]
    if placements and rules and placements!=rules["version"]:
        data["placements"] = rules
    elif known==version:
        return Response(status_code=204,headers={"Cache-Control":"no-store"})
    data["version"]=version
    return Response(json.dumps(data), media_type="application/json", headers={
        "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff",
    })


@app.get("/preview/")
@app.get("/preview")
def preview(request: Request):
    if not request.client or not allowed(request.client.host):
        return Response(status_code=403)
    # Match the origin of the installed userscript, even for old IP bookmarks.
    host = network.advertised(network.address(request))
    authority = f"{host}:{network.current['display_port']}"
    if runtime.LIVE and (request.url.path != "/preview" or request.headers.get("host","").lower() != authority):
        return Response(status_code=307, headers={"Location":f"http://{authority}/preview","Cache-Control":"no-store"})
    return Response(Path(__file__).with_name("preview.html").read_bytes(), media_type="text/html",
                    headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
                             "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})
