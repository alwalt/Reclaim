"""Local public forecasts. Store only the last good response for each feed."""
from datetime import datetime, timezone
import json
import preferences
import math
from pathlib import Path
import sqlite3
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

import runtime
import integrations
ZONE = runtime.LOCATION["timezone"]
CITY = runtime.LOCATION["city"]
FORECAST = "https://api.open-meteo.com/v1/forecast"
AIR = "https://air-quality-api.open-meteo.com/v1/air-quality"
UNIT="F" if runtime.WEATHER["temperature_unit"]=="fahrenheit" else "C"
WIND={"kmh":"km/h","ms":"m/s","kn":"kn","mph":"mph"}[runtime.WEATHER["wind_unit"]]
CURRENT = "temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m,is_day"
HOURLY = "temperature_2m,weather_code,precipitation_probability,uv_index"
DAILY = "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,uv_index_max,sunrise,sunset"
FEEDS = {
    "forecast": (1800, FORECAST, dict(current=CURRENT, hourly=HOURLY, forecast_days=2)),
    "week": (10800, FORECAST, dict(daily=DAILY, forecast_days=8)),
    "air": (3600, AIR, {"current":"us_aqi", "forecast_days":1}),
}
SCHEMA = """CREATE TABLE IF NOT EXISTS weather_cache_v2(
 name TEXT PRIMARY KEY, fetched INTEGER NOT NULL, payload TEXT NOT NULL
);"""


def download(url):
    req=Request(url,headers={"User-Agent":"ReclaimCards/1.0 (personal weather display)"})
    with urlopen(req,timeout=18) as r:
        return json.load(r)


def valid(value):
    return type(value) in (int,float) and math.isfinite(value)


def rows(src, columns, minimum):
    keys=["time",*columns.split(",")]
    values=list(zip(*(src[k] for k in keys),strict=True))
    if len(values)<minimum or any(not valid(row[0]) or not valid(row[1]) for row in values[:minimum]):
        raise ValueError("Incomplete weather data")
    return [dict(zip(keys,row)) for row in values]


def normalize(name, data, unit=UNIT):
    if name=="week":
        if data["daily_units"]["temperature_2m_max"]!="°"+unit:
            raise ValueError("Unexpected unit")
        return rows(data["daily"],DAILY,7)
    current=data["current"]
    if not valid(current.get("time")):
        raise ValueError("Missing timestamp")
    if name=="air":
        if not valid(current.get("us_aqi")):
            raise ValueError("Missing AQI")
        return current
    if data["current_units"]["temperature_2m"]!="°"+unit or not valid(current.get("temperature_2m")):
        raise ValueError("Unexpected temperature unit")
    return {"current":current,"hours":rows(data["hourly"],HOURLY,24)}


def identity(settings):
    if settings=={**runtime.LOCATION,**runtime.WEATHER}:
        return runtime.WEATHER_ID
    return runtime.fingerprint(settings)


def refresh(db, fetch=download, now=None):
    settings=integrations.forecast(db)
    cache_id=identity(settings)
    position={k:settings[k] for k in ("latitude","longitude","timezone")}
    position["timeformat"]="unixtime"
    unit="F" if settings["temperature_unit"]=="fahrenheit" else "C"
    if not settings["enabled"]:
        return []
    db.executescript(SCHEMA)
    now=int(time.time()) if now is None else now
    failed=[]
    config=preferences.load(db)[1]
    for name,(_,base,params) in FEEDS.items():
        period=config[name]*60
        previous=db.execute("SELECT fetched,payload FROM weather_cache_v2 WHERE name=?",(name,)).fetchone()
        # Compare clock buckets so timer jitter doesn't skip a refresh.
        if previous and previous[0]//period==now//period and json.loads(previous[1]).get("deployment")==cache_id:
            continue
        try:
            query={**position,**params}
            if name!="air":
                query.update(temperature_unit=settings["temperature_unit"],wind_speed_unit=settings["wind_unit"])
            result=normalize(name,fetch(base+"?"+urlencode(query)),unit)
            with db:
                db.execute("INSERT OR REPLACE INTO weather_cache_v2 VALUES(?,?,?)",
                           (name,now,json.dumps(dict(deployment=cache_id,data=result),allow_nan=False)))
            print(name,"updated")
        except Exception as e:
            print(name,"unchanged",type(e).__name__,getattr(e,"code",""),file=sys.stderr)
            failed.append(name)
    return failed


def snapshot(db, now=None):
    now=int(time.time()) if now is None else now
    settings=integrations.forecast(db)
    local=ZoneInfo(settings["timezone"])
    cache_id=identity(settings)
    def date(ts):
        return datetime.fromtimestamp(ts,local).date()
    payload={}
    meta={}
    config=preferences.load(db)[1]
    for name,ts,raw in db.execute("SELECT name,fetched,payload FROM weather_cache_v2"):
        entry=json.loads(raw)
        if not settings["enabled"] or entry.get("deployment")!=cache_id:
            continue
        data=entry["data"]
        age=max(0,now-ts)
        meta[name]={"fetched":ts,"stale":age>config[name]*60+300}
        if name=="forecast":
            payload["current"]=data["current"]
            payload["hours"]=[h for h in data["hours"] if h["time"]+3600>now][:12]
        elif name=="week":
            # Open-Meteo daily timestamps identify calendar dates in the requested timezone.
            payload["days"]=[d for d in data if date(d["time"])>=date(now)][:7]
        elif name=="air":
            payload["air"]=data
    return {"location":settings["city"],"timezone":settings["timezone"],
            "unit":"F" if settings["temperature_unit"]=="fahrenheit" else "C",
            "wind_unit":{"kmh":"km/h","ms":"m/s"}.get(settings["wind_unit"],settings["wind_unit"]),
            "enabled":settings["enabled"],"deployment":runtime.WEATHER_ID,
            "feeds":meta,"as_of":now,**payload}


if __name__=="__main__":
    db=sqlite3.connect(runtime.DB,timeout=15)
    try:
        source_id = identity(integrations.forecast(db))
        failed = refresh(db)
        with db:
            integrations.write(db,"weather_status",dict(identity=source_id, failed=failed))
        data = snapshot(db)
        if "current" in data or not data["enabled"]:
            target = Path("/var/cache/reclaim-weather/weather.json")
            temp = target.with_suffix(".tmp")
            temp.write_text(json.dumps(data, allow_nan=False))
            temp.chmod(0o644)
            temp.replace(target)
        else:
            Path("/var/cache/reclaim-weather/weather.json").unlink(missing_ok=True)
        sys.exit(1 if failed else 0)
    finally:
        db.close()
