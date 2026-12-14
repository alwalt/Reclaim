"""Export a small rotating batch from the library to the isolated display server."""
import json
from pathlib import Path
import random
import sqlite3
import time

import runtime
import integrations
import daily
import preferences


def snapshot(db, now):
    revision,config=preferences.load(db)
    day=preferences.learning_day(config,now)
    batch=config["batch"]
    period=config["rotation"]*3600
    cards = [{k: row[k] for k in ("kind","title","body","by","url","license_url")}
             for kind in daily.KINDS if runtime.SOURCES[kind] and config.get("show_"+kind,True) for row in daily.read(db,day,kind,config[kind])]
    ids = [row[0] for row in db.execute(
        "SELECT id FROM cards WHERE active=1 AND source='readwise' AND kind='highlight' ORDER BY id")]
    deck = []
    library = None
    if ids and config["show_highlight"] and integrations.read(db,"readwise",runtime.SOURCES["highlight"]):
        if config["selection"] == "shuffle":
            library = runtime.fingerprint(ids)
            # Export display fields only. No library IDs, notes, tokens or inactive rows.
            deck = [dict(row) for row in db.execute("""
                SELECT kind,body,title,byline AS "by" FROM cards
                WHERE active=1 AND source='readwise' AND kind='highlight' ORDER BY id""")]
        # Keep a conventional batch available for old clients.
        random.Random("reclaim-v1").shuffle(ids)
        start = (now // period * batch) % len(ids)
        for number in (ids[start:] + ids[:start])[:batch]:
            row = db.execute("""SELECT kind,body,title,byline AS "by" FROM cards
                WHERE id=? AND active=1 AND source='readwise' AND kind='highlight'""",
                (number,)).fetchone()
            if row:
                cards.append(dict(row))
    policy={"weather":config["show_weather"],"mix":config["mix"],"weights":{k[:-7]:config[k] for k in preferences.WEIGHTS},
            "forecast":config["forecast"],"rotation":config["rotation"]}
    result = {"day":day.isoformat(), "generated":now, "profiles":preferences.profiles(db), "cards":cards,"revision":revision,
            "policy":policy,"window":now//period,"deployment":runtime.DISPLAY_ID}
    if config["easylist"]:
        rules = integrations.read(db,"easylist_data")
        if rules:
            result["_placements"] = rules
    if deck:
        result["_deck"] = deck
        result["_library"] = library
    return result


if __name__=="__main__":
    path = Path("/var/cache/reclaim-display/cards.json")
    with sqlite3.connect(runtime.DB.as_uri()+"?mode=ro",uri=True,timeout=8) as db:
        db.row_factory=sqlite3.Row
        started=time.time_ns()
        db.execute("BEGIN")
        now=int(time.time())
        rev,cfg=preferences.load(db)
        try:
            old=json.loads(path.read_text())
            period=cfg["publish"]*60
            request=runtime.DB.parent/"display.request"
            if (not request.exists() or request.stat().st_mtime_ns<=old.get("started_ns",0)) and (
                    "profiles" in old and old.get("build")=="@@VERSION@@" and old.get("policy",{}).get("weather")==cfg["show_weather"]
                    and old.get("deployment")==runtime.DISPLAY_ID and old.get("revision")==rev
                    and old.get("day")==preferences.learning_day(cfg,now).isoformat()
                    and old["generated"]//period==now//period):
                raise SystemExit(0)
        except (OSError,ValueError,KeyError):
            pass
        data=snapshot(db,now)
        data["started_ns"]=started
        data["build"]="@@VERSION@@"
    temp=path.with_suffix(".tmp")
    temp.write_text(json.dumps(data,ensure_ascii=False),encoding="utf-8")
    temp.chmod(0o644)
    temp.replace(path)
