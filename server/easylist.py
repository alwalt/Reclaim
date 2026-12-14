"""Compile a conservative, data-only subset of EasyList. No CSS or script execution."""
from http.client import HTTPException
import re
import time
from urllib.request import Request, urlopen

import integrations
import preferences
import runtime

URL = "https://easylist.to/easylist/easylist.txt"
LIMIT = 12_000_000
DOMAIN = re.compile(r"(?:[a-z0-9][a-z0-9-]*\.)+[a-z][a-z0-9-]*")
TOKEN = re.compile(r"[.#][a-zA-Z_][a-zA-Z0-9_-]{1,79}")
AD = re.compile(r"(?:^|[-_])(?:ad|ads|adunit|adslot|advertisement|advertising)(?:[-_]|$)", re.I)


def compile_rules(text):
    lines = text.splitlines()
    if not lines or not lines[0].startswith("[Adblock Plus") or "! Title: EasyList" not in lines[:15]:
        raise ValueError("Unrecognized EasyList response")
    # Conservatively drop a selector everywhere if any site makes an exception.
    excluded = {line.split("#@#", 1)[1] for line in lines if "#@#" in line}
    rules = set()
    count = 0
    for line in lines:
        if not line or line.startswith(("!", "[")):
            continue
        count += 1
        scope, sep, token = line.partition("##")
        if not sep or token in excluded or not TOKEN.fullmatch(token) or not AD.search(token[1:]):
            continue
        if scope and (len(scope)>253 or not DOMAIN.fullmatch(scope)):
            continue
        rules.add((scope, token))
    if not 50 <= len(rules) <= 25000:
        raise ValueError("Unexpected rule count")
    groups = {}
    for domain, token in sorted(rules):
        groups.setdefault(domain, []).append(token)
    data = dict(version=runtime.fingerprint(groups), groups=groups, source=URL,
                attribution="Adapted from the EasyList authors (https://easylist.to/)",
                license="https://creativecommons.org/licenses/by-sa/3.0/")
    return data, dict(accepted=len(rules), skipped=count-len(rules))


def fetch():
    request = Request(URL, headers={"User-Agent": "Reclaim/@@VERSION@@ (+https://github.com/alwalt/Reclaim)"})
    with urlopen(request, timeout=20) as response:
        raw = response.read(LIMIT+1)
        if len(raw)>LIMIT or not response.geturl().startswith("https://"):
            raise ValueError("Invalid download")
        return raw.decode("utf-8-sig")


def update(db, download=fetch):
    if not preferences.load(db)[1]["easylist"]:
        return
    now = int(time.time())
    state = integrations.read(db, "easylist_status", {})
    if now-state.get("attempt",0) < (3600 if state.get("failed") else 86400):
        return
    try:
        data, counts = compile_rules(download())
        if counts["accepted"] < state.get("accepted",0)*0.6:
            raise ValueError("Possible truncated list")
    except (OSError, ValueError, EOFError, HTTPException):
        with db:
            integrations.write(db, "easylist_status", dict(state, attempt=now, failed=True))
        return
    with db:
        integrations.write(db, "easylist_data", data)
        integrations.write(db, "easylist_status", dict(counts, attempt=now, updated=now, failed=False))
    (runtime.DB.parent/"display.request").touch()
