"""Local diagnostics for authenticated administrators and a cached release check."""
from http.client import HTTPException
from zoneinfo import ZoneInfo
import os
import fcntl
import json
import re
import shutil
import socket
import ssl
import subprocess
import time
from pathlib import Path
from urllib.request import Request, urlopen

import integrations
import network
import preferences
import runtime
import weather

STARTED = time.monotonic()
RELEASE = "@@RELEASE@@"
LATEST = "https://api.github.com/repos/alwalt/Reclaim/releases/latest"
SNAPSHOT = Path("/var/cache/reclaim-display/cards.json")
CERT = Path("/etc/reclaim/server.crt")
DAY = 86400


def version(value):
    if isinstance(value, str) and re.fullmatch(r"v[0-9]{1,8}\.[0-9]{1,8}\.[0-9]{1,8}", value):
        return tuple(map(int, value[1:].split(".")))
    return None


def read_json(path):
    try:
        data = json.loads(path.read_bytes())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def check_release(directory, now):
    """Called by the existing daily-content job, including manual refreshes."""
    target = directory / "release-check.json"
    try:
        with (directory / ".release.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            old = read_json(target)
            if isinstance(old.get("attempt"), int) and 0 <= now - old["attempt"] < DAY:
                return
            data = dict(attempt=now, latest=old.get("latest"), checked=old.get("checked"))
            try:
                req = Request(LATEST, headers={"User-Agent": "Reclaim-release-check",
                                               "Accept": "application/vnd.github+json"})
                with urlopen(req, timeout=8) as response:
                    result = json.loads(response.read(262144))
                if (isinstance(result, dict) and not result.get("draft") and not result.get("prerelease")
                        and version(result.get("tag_name"))):
                    data.update(latest=result["tag_name"], checked=now)
            except (OSError, ValueError, HTTPException, EOFError):
                pass
            temp = target.with_suffix(".tmp")
            temp.write_text(json.dumps(data))
            temp.replace(target)
    except OSError:
        return


def installation_method():
    if os.environ.get("RECLAIM_INSTALL_METHOD") == "docker":
        return "Docker"
    if Path("/opt/reclaim/RELEASE").is_file():
        return "Proxmox LXC"
    try:
        if Path("/run/systemd/container").read_text().strip() == "lxc":
            return "LXC"
    except OSError:
        pass
    return "Native"


def software(directory, now):
    data = read_json(directory / "release-check.json")
    current = version(RELEASE)
    latest = version(data.get("latest"))
    checked = data.get("checked")
    if not isinstance(checked, int) or not latest:
        checked = None
    return dict(installed=RELEASE if current else None, latest=data["latest"] if latest else None,
                method=installation_method(), ahead=bool(current and latest and current > latest),
                checked=checked, available=bool(current and latest and latest > current),
                failed=bool(data.get("attempt") and data["attempt"] != checked),
                overdue=bool(checked and now - checked > 2 * DAY))


def certificate(now):
    try:
        result = subprocess.run(["openssl", "x509", "-in", str(CERT), "-enddate", "-noout"],
                                capture_output=True, check=True, text=True, timeout=3)
        expiry = ssl.cert_time_to_seconds(result.stdout.strip().split("=", 1)[1])
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return "warning", "Cannot read the certificate expiry"
    date = time.strftime("%Y-%m-%d", time.gmtime(expiry))
    if expiry <= now:
        return "error", f"Expired {date} UTC · Renew the certificate"
    if expiry - now <= 30 * DAY:
        return "warning", f"Expires {date} UTC · Renew soon"
    return "ok", f"Expires {date} UTC"


def storage(directory):
    try:
        total, _, free = shutil.disk_usage(directory)
    except OSError:
        return "warning", "Cannot read available disk space"
    threshold = max(500 * 1024**2, min(total * .05, 5 * 1024**3))
    level = "error" if free < 100 * 1024**2 else "warning" if free < threshold else "ok"
    return level, f"{free / 1024**3:.2f} GiB free on the library volume"


def feed(now, period):
    if runtime.LIVE:
        bind = network.current["bind"]
        address = "127.0.0.1" if bind == "*" else bind
        try:
            with socket.create_connection((address, network.current["display_port"]), timeout=1,
                                          source_address=(address, 0)):
                pass
        except OSError:
            return "error", "Feed listener unavailable · Check the display service", None
    data = read_json(SNAPSHOT)
    stamp = data.get("generated")
    if (not isinstance(stamp, int) or not isinstance(data.get("cards"), list)
            or data.get("deployment") != runtime.DISPLAY_ID):
        return "warning", "No valid card snapshot yet", None
    if now - stamp > DAY:
        return "error", "Snapshot expired · Check the display job", stamp
    if now - stamp > period * 60 + 600:
        return "warning", "Snapshot overdue · Check the display job", stamp
    return "ok", "Snapshot published", stamp


def report(db, directory, state, now):
    cfg, counts = state["config"], state["counts"]
    rows = []

    def add(name, level, detail, timestamp=None):
        rows.append(dict(name=name, level=level, detail=detail, timestamp=timestamp))

    minutes = int((time.monotonic() - STARTED) / 60)
    add("Dashboard", "ok", f"Running for {minutes // 60} h {minutes % 60} min")
    add("Database", "ok", f"Readable · {counts['highlight']:,} active highlights")
    add("Browser feed", *feed(now, cfg["publish"]))
    rw = state["integrations"]
    stamp = (rw.get("result") or {}).get("finished")
    if not rw["connected"]:
        add("Readwise", "off", "Disconnected")
    elif rw["sync"] == "failed":
        auth = integrations.read(db, "sync_auth_error", False)
        add("Readwise", "error", "Authorization failed · Replace the token in Integrations" if auth
            else "Sync failed · Retry in Integrations", stamp)
    elif rw["sync"] in ("queued", "running"):
        started = integrations.read(db, "sync_started") if rw["sync"] == "running" else None
        if not started:
            try:
                started = (directory / "readwise.request").stat().st_mtime
            except OSError:
                started = now
        late = now - started > 2100
        add("Readwise", "warning" if late else "waiting",
            "Sync overdue · Check the import job" if late else "Sync " + rw["sync"], stamp)
    elif not stamp or now - stamp > (cfg["readwise_interval"] + 1) * 3600:
        add("Readwise", "warning", "Sync overdue · Try Sync now in Integrations", stamp)
    else:
        add("Readwise", "ok", "Last successful import", stamp)

    daily = integrations.read(db, "daily_status", {})
    slot = preferences.latest_slot(now, cfg["daily_hour"], 24,
                                   ZoneInfo(cfg["schedule_timezone"]))
    for kind, label in (("history", "History"), ("wikipedia", "Wikipedia"), ("word", "Vocabulary")):
        if not runtime.SOURCES[kind] or not cfg[kind] or not cfg.get("show_" + kind, True):
            add(label, "off", "Disabled")
            continue
        count = counts.get(kind, 0)
        failed = daily.get("day") == state["day"] and kind in daily.get("failed", [])
        if count >= cfg[kind]:
            add(label, "ok", f"{count} available · {state['day']}")
        elif failed or now - slot > 4500:
            add(label, "warning", f"{count} of {cfg[kind]} available · " +
                ("Refresh failed" if failed else "Refresh overdue"))
        else:
            add(label, "waiting", "Waiting for the scheduled refresh")

    wx = integrations.read(db, "weather_status", {})
    if not cfg["show_weather"]:
        add("Weather", "off", "Disabled")
    else:
        identity = weather.identity(rw["weather"])
        cache = dict(db.execute("""SELECT name,fetched FROM weather_cache_v2
            WHERE CASE WHEN json_valid(payload) THEN json_extract(payload,'$.deployment') END = ?""",
                                (identity,)))
        for key, label in (("forecast", "Weather"), ("week", "Weekly outlook"), ("air", "Air quality")):
            stamp = cache.get(key)
            if wx.get("identity") == identity and key in wx.get("failed", []):
                add(label, "warning", "Refresh failed · Check Integrations", stamp)
            elif not stamp or now - stamp > cfg[key] * 60 + 900:
                add(label, "warning", "No recent data · Check the weather job", stamp)
            else:
                add(label, "ok", "Forecast received" if key != "air" else "Updated", stamp)
    add("Storage", *storage(directory))
    add("HTTPS certificate", *certificate(now))
    info = software(directory, now)
    script = (state.get("installation") or {}).get("version")
    info["userscript"] = "v" + script if script else None
    return dict(rows=rows, software=info, time=now)
