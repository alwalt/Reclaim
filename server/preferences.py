"""Validated household settings shared by the API and scheduled jobs."""
from datetime import datetime, timedelta
import json
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import runtime
import integrations

ZONE=ZoneInfo(runtime.LOCATION["timezone"])
SCHEMA="""CREATE TABLE IF NOT EXISTS preferences(
 id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, data TEXT NOT NULL);"""
DEFAULTS=dict(easylist=False,schedule_timezone=ZONE.key, show_highlight=True, show_history=True, show_wikipedia=True, show_weather=runtime.WEATHER["enabled"],
              selection="batch", batch=8, rotation=6, history=5, wikipedia=5, word=1,
              readwise_hour=4, readwise_interval=24, daily_hour=0,
              forecast=30, air=60, week=180, publish=10,
              mix="interleave", highlight_weight=40, history_weight=20,
              wikipedia_weight=15, word_weight=15, weather_weight=10)
CHOICES=dict(selection=["batch","shuffle"], rotation=[1,2,3,4,6,8,12,24], readwise_interval=[6,12,24],
             forecast=[15,30,60,120], air=[30,60,120,180,360],
             week=[60,120,180,360,720], publish=[5,10,15,30,60],
             mix=["interleave","weighted"],word=[0,1])
LIMITS=dict(batch=(1,50),history=(0,10),wikipedia=(0,10),
            daily_hour=(0,23),readwise_hour=(0,23))
WEIGHTS=[k for k in DEFAULTS if k.endswith("_weight")]
LIMITS.update({k:(0,100) for k in WEIGHTS})


def validate(data, *, saving=True):
    if not isinstance(data,dict) or set(data)!=set(DEFAULTS):
        raise ValueError("Expected a complete set of preferences")
    for k,v in data.items():
        if type(v) is not type(DEFAULTS[k]):
            raise ValueError("Invalid type for "+k)
        if k in CHOICES and v not in CHOICES[k]:
            raise ValueError("Unsupported value for "+k)
        if k in LIMITS and not LIMITS[k][0]<=v<=LIMITS[k][1]:
            raise ValueError("Out of range for "+k)
    zone=data["schedule_timezone"]
    try:
        if not zone.isascii() or len(zone)>100:
            raise ValueError
        ZoneInfo(zone)
    except (ValueError,OSError,ZoneInfoNotFoundError):
        raise ValueError("Choose a valid schedule time zone") from None
    if sum(data[k] for k in WEIGHTS)!=100:
        raise ValueError("Distribution must total 100%")
    visible=[k for k in WEIGHTS if data.get("show_"+k[:-7],True) and data.get(k[:-7],1)]
    if saving and data["mix"]=="weighted" and visible and not any(data[k] for k in visible):
        raise ValueError("Give at least one enabled source a positive percentage")
    return data


def load(db):
    config=DEFAULTS.copy()
    revision=0
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='preferences'").fetchone():
        row=db.execute("SELECT revision,data FROM preferences WHERE id=1").fetchone()
        if row:
            revision=row[0]
            config.update(json.loads(row[1]))
    config["show_weather"]=integrations.forecast(db)["enabled"]
    # Existing libraries may have disabled their only weighted source independently.
    return revision,validate(config,saving=False)


def latest_slot(now, hour, interval, zone=ZONE):
    # Compute in local wall time, including the previous day before today's slot.
    local=datetime.fromtimestamp(now,zone)
    slot=local.replace(hour=hour,minute=0,second=0,microsecond=0,fold=0)
    delta=(local-slot)//timedelta(hours=interval)
    return (slot+timedelta(hours=interval*delta)).timestamp()


def learning_day(config, now):
    zone=ZoneInfo(config["schedule_timezone"])
    return datetime.fromtimestamp(latest_slot(now,config["daily_hour"],24,zone),zone).date()


def readwise_slot(config, now):
    return latest_slot(now,config["readwise_hour"],config["readwise_interval"],ZoneInfo(config["schedule_timezone"]))


PROFILE_DEFAULTS = [
    {"id":"work","name":"Work","sources":["history","word"]},
    {"id":"kitchen","name":"Kitchen","sources":["highlight","weather"]},
]


def profiles(db):
    return integrations.read(db,"profiles",PROFILE_DEFAULTS)


def validate_profiles(items):
    import re
    if not isinstance(items,list) or len(items)>16:
        raise ValueError("Choose up to 16 custom profiles.")
    ids={"all"}
    names={"all shared"}
    kinds={key[:-7] for key in WEIGHTS}
    for item in items:
        if not isinstance(item,dict) or set(item)!={"id","name","sources"}:
            raise ValueError("Invalid profile.")
        code,name,selected=item["id"],item["name"],item["sources"]
        if not isinstance(code,str) or not re.fullmatch("[a-z0-9-]{1,40}",code) or code in ids:
            raise ValueError("Invalid or duplicate profile ID.")
        if (not isinstance(name,str) or not name.isprintable() or not 1<=len(name)<=40
                or name!=name.strip() or name.casefold() in names):
            raise ValueError("Use a unique name of 1–40 characters for each profile.")
        if (not isinstance(selected,list) or not selected or
                any(not isinstance(k,str) or k not in kinds for k in selected)
                or len(set(selected))!=len(selected)):
            raise ValueError("Choose at least one source for each profile.")
        ids.add(code)
        names.add(name.casefold())
    return items
