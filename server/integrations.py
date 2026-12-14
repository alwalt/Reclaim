"""Private integration state. Only the worker and dashboard handle the token."""
from contextlib import contextmanager
from pathlib import Path
import time
import fcntl
import json
import os
import tempfile
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import HTTPException
import runtime

SCHEMA = """CREATE TABLE IF NOT EXISTS integrations (
 name TEXT PRIMARY KEY, value TEXT NOT NULL
);"""


def read(db, name, default=None):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='integrations'").fetchone():
        return default
    row=db.execute("SELECT value FROM integrations WHERE name=?", (name,)).fetchone()
    return json.loads(row[0]) if row else default


def write(db, name, value):
    db.execute("INSERT OR REPLACE INTO integrations VALUES (?,?)", (name,json.dumps(value)))


def forecast(db):
    return read(db,"weather",{**runtime.LOCATION, **runtime.WEATHER})


def validate(data):
    if not isinstance(data,dict) or set(data)!=set(runtime.LOCATION)|set(runtime.WEATHER):
        raise ValueError
    city=data["city"]
    if not isinstance(city,str) or not city.strip() or len(city)>100 or not city.isprintable():
        raise ValueError
    for key,limit in (("latitude",90),("longitude",180)):
        v=data[key]
        if type(v) not in (float,int) or not -limit<=v<=limit:
            raise ValueError
    if type(data["enabled"])!=bool or data["temperature_unit"] not in ("fahrenheit","celsius") or data["wind_unit"] not in ("mph","kmh","ms","kn"):
        raise ValueError
    zone=data["timezone"]
    if not isinstance(zone,str) or not zone.isascii() or len(zone)>100:
        raise ValueError
    try:
        ZoneInfo(zone)
    except (ZoneInfoNotFoundError, OSError):
        raise ValueError from None
    return data


def key(directory):
    return directory/".integrations"/"readwise.key"


@contextmanager
def exclusive(directory):
    folder=key(directory).parent
    folder.mkdir(mode=0o700, exist_ok=True)
    with (folder/"sync.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        yield


def save_key(directory,token):
    target=key(directory)
    with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as f:
        temp=Path(f.name)
        try:
            f.write(token.encode("ascii"))
            f.flush()
            os.fsync(f.fileno())
            os.replace(temp,target)
        finally:
            temp.unlink(missing_ok=True)


def status(directory,db):
    return dict(connected=key(directory).is_file(),sync=read(db,"sync","idle"),
                result=read(db,"sync_result"),weather=forecast(db))


def perform(directory,database,data):
    action=data.get("action") if isinstance(data,dict) else None
    if action=="locations":
        from urllib.parse import urlencode
        from weather import download
        query=data.get("query")
        if not isinstance(query,str) or not 2<=len(query.strip())<=100 or not query.isprintable():
            raise HTTPException(422,"Enter a city or postal code.")
        url="https://geocoding-api.open-meteo.com/v1/search?"+urlencode(dict(name=query.strip(),count=8,language="en"))
        try:
            places=[]
            for item in download(url).get("results",[]):
                if not item.get("timezone"):
                    continue
                label=", ".join(dict.fromkeys(x for x in (item["name"],item.get("admin1"),item.get("country_code")) if x))
                place=dict(city=label[:100],latitude=item["latitude"],longitude=item["longitude"],timezone=item["timezone"])
                validate({**runtime.WEATHER,**place})
                places.append(place)
            return dict(places=places)
        except (OSError,ValueError,KeyError,TypeError,AttributeError):
            raise HTTPException(502,"City search unavailable. Try again or enter coordinates manually.") from None
    if action=="weather":
        with database(True) as db:
            settings=data.get("weather")
            if isinstance(settings,dict) and "enabled" not in settings:
                settings={**settings,"enabled":forecast(db)["enabled"]}
            try:
                settings=validate(settings)
            except ValueError:
                raise HTTPException(422,"Check the city, coordinates, time zone and units.") from None
            write(db,"weather",settings)
        (directory/"weather.request").write_text(str(time.time_ns()))
    elif action in ("connect","disconnect","sync"):
        import readwise_sync
        try:
            with exclusive(directory):
                target=key(directory)
                if action=="connect":
                    token=data.get("token")
                    if not isinstance(token,str) or not 1<=len(token)<=512 or not token.isascii() or not token.isprintable() or " " in token:
                        raise HTTPException(422,"Enter a valid Readwise token.")
                    try:
                        readwise_sync.get(token,"auth/")
                    except Exception:
                        raise HTTPException(422,"Could not verify the token. Check Readwise and try again.") from None
                    save_key(directory,token)
                elif action=="disconnect":
                    target.unlink(missing_ok=True)
                elif not target.is_file():
                    raise HTTPException(409,"Connect Readwise first.")
                with database(True) as db:
                    if action=="disconnect":
                        write(db,"sync_result",None)
                    write(db,"readwise",action!="disconnect")
                    write(db,"sync","idle" if action=="disconnect" else "queued")
            if action=="disconnect":
                (directory/"display.request").touch()
            else:
                (directory/"readwise.request").write_text(str(time.time_ns()))
        except BlockingIOError:
            raise HTTPException(409,"A sync is running. Try again after it finishes.") from None
    else:
        raise HTTPException(422,"Unknown integration action.")
    with database() as db:
        return status(directory,db)
