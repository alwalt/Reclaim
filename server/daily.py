"""Refresh daily learning cards and optional community placement rules."""
import calendar
import preferences
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import random
import re
import sqlite3
import sys
import time
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

import runtime
KINDS = ("word", "history", "wikipedia")
SCHEMA = """
CREATE TABLE IF NOT EXISTS daily_cards (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, kind TEXT NOT NULL,
    title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL,
    byline TEXT NOT NULL, position INTEGER NOT NULL,
    last_served TEXT, times_served INTEGER NOT NULL DEFAULT 0,
    UNIQUE(day,kind,position)
);
"""
LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/"


def today(db):
    return preferences.learning_day(preferences.load(db)[1],time.time())


def download(url):
    req = Request(url, headers={
        "User-Agent": "ReclaimCards/1.0 (self-hosted personal reading cards)",
        "Accept": "application/json",
    })
    with urlopen(req, timeout=25) as response:
        data = json.load(response)
    if "error" in data and data["error"].get("code") != "missingtitle":
        raise ValueError("Wikimedia API error")
    return data


def tidy(text):
    return " ".join((text or "").split())


def article(title, domain="wikipedia"):
    return f"https://en.{domain}.org/wiki/" + quote(title.replace(" ", "_"), safe=":/")


def history(day, fetch, limit=5):
    date_title = calendar.month_name[day.month] + " " + str(day.day)
    events = fetch("https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/" +
                   day.strftime("%m/%d"))["events"]
    result = []
    seen = set()
    for event in events:
        text = tidy(event.get("text"))
        year = event.get("year")
        if not isinstance(year, int) or not text or len(text)>420 or text in seen:
            continue
        seen.add(text)
        label = str(year) if year > 0 else f"{1-year} BCE"
        result.append((f"{date_title} · {label}", text, article(date_title)+"#Events"))
    random.Random(day.isoformat()).shuffle(result)
    return result[:limit]


def introduction(text):
    text = tidy((text or "").strip().split("\n")[0])
    if len(text) <= 340:
        return text
    ends = [m.end() for m in re.finditer(r"[.!?](?=\s)", text[:340]) if m.end() >= 60]
    return text[:ends[-1]] if ends else text[:330].rsplit(" ",1)[0]+"…"


def wikipedia(day, fetch, limit=5):
    result = []
    seen = set()
    params = dict(action="query", format="json", formatversion=2, generator="random",
                  grnnamespace=0, grnfilterredir="nonredirects", grnlimit=15,
                  prop="extracts|pageprops", ppprop="disambiguation", exintro=1,
                  explaintext=1, exlimit=15, exchars=550)
    for attempt in range(2):
        if attempt:
            time.sleep(1)
        pages = fetch("https://en.wikipedia.org/w/api.php?"+urlencode(params))["query"]["pages"]
        for page in pages:
            text = introduction(page.get("extract"))
            title = tidy(page.get("title"))
            if (len(text)<60 or not title or title in seen or
                "disambiguation" in page.get("pageprops",{}) or
                title.startswith(("List of ", "Index of ")) or "may refer to:" in text):
                continue
            seen.add(title)
            result.append((title,text,article(title)))
            if len(result)==limit:
                return result
    return result


class WordParser(HTMLParser):
    """Extract the rendered term and the first sense, discarding all markup."""
    def __init__(self):
        super().__init__()
        self.parts = {"title": [], "description": []}
        self.current = None
        self.depth = 0
        self.tag = None

    def handle_starttag(self, tag, attrs):
        element = dict(attrs).get("id")
        if element in ("WOTD-rss-title", "WOTD-rss-description"):
            self.current = element.removeprefix("WOTD-rss-")
            self.tag = tag
            self.depth = 1
        elif self.current and tag == self.tag:
            self.depth += 1

    def handle_endtag(self, tag):
        if self.current == "description" and tag == "li" and tidy("".join(self.parts["description"])):
            self.current = None
        elif self.current and tag == self.tag:
            self.depth -= 1
            if not self.depth:
                self.current = None

    def handle_data(self, data):
        if self.current:
            self.parts[self.current].append(data)


def word(day, fetch):
    name = calendar.month_name[day.month] + " " + str(day.day)
    for suffix in (f"{day.year}/{name}", name):
        page = "Wiktionary:Word of the day/" + suffix
        params = dict(action="parse", format="json", formatversion=2, page=page, prop="text")
        reply = fetch("https://en.wiktionary.org/w/api.php?"+urlencode(params))
        parser = WordParser()
        parser.feed(reply.get("parse",{}).get("text",""))
        title, body = [tidy("".join(parser.parts[k])) for k in ("title","description")]
        if title and body:
            return [(title, introduction(body), article(page,"wiktionary"))]
    return []


def refresh(db, day, fetch=download):
    db.executescript(SCHEMA)
    config=preferences.load(db)[1]
    failed = []
    for kind, load in (("word",word), ("history",history), ("wikipedia",wikipedia)):
        try:
            if not runtime.SOURCES[kind]:
                continue
            target=config[kind]
            existing={r[0] for r in db.execute("SELECT url FROM daily_cards WHERE day=? AND kind=?", (day.isoformat(),kind))}
            count=db.execute("SELECT COUNT(*) FROM daily_cards WHERE day=? AND kind=?", (day.isoformat(),kind)).fetchone()[0]
            if count>=target:
                continue
            cards = load(day,fetch) if kind=="word" else load(day, fetch, target)
            if kind=="wikipedia":
                cards=[row for row in cards if row[2] not in existing][:target-count]
            else:
                cards=cards[count:]
            if not cards:
                raise ValueError("Empty feed")
            byline = ("Wiktionary" if kind=="word" else "Wikipedia")+" contributors · CC BY-SA 4.0"
            with db:
                for pos,(title,body,url) in enumerate(cards,start=count):
                    uid = sha256(f"{day}/{kind}/{pos}".encode()).hexdigest()[:24]
                    db.execute("""INSERT OR IGNORE INTO daily_cards
                        (id,day,kind,title,body,url,byline,position) VALUES (?,?,?,?,?,?,?,?)""",
                        (uid,day.isoformat(),kind,title,body,url,byline,pos))
            print(kind, len(cards))
        except Exception as err:
            failed.append(kind)
            print(kind, type(err).__name__, getattr(err,"code",""),file=sys.stderr)
    with db:
        db.execute("DELETE FROM daily_cards WHERE day < date(?, '-7 days')", (day.isoformat(),))
    return failed


def read(db, day, kind=None, count=21, cooldown=0, draw=False):
    if kind is not None and kind not in KINDS:
        raise ValueError("Invalid daily source")
    order = "last_served,times_served,random()" if draw else "CASE kind WHEN 'word' THEN 0 WHEN 'history' THEN 1 ELSE 2 END,position"
    rows = db.execute(f"""SELECT id,day,kind,title,body,byline AS "by",url FROM daily_cards
        WHERE day=? AND (? IS NULL OR kind=?) AND
        (last_served IS NULL OR last_served<=datetime('now',?))
        ORDER BY {order} LIMIT ?""",(day.isoformat(),kind,kind,f"-{cooldown} hours",count))
    result = [dict(row,license_url=LICENSE) for row in rows]
    if draw:
        db.executemany("UPDATE daily_cards SET last_served=CURRENT_TIMESTAMP,times_served=times_served+1 WHERE id=?",
                       [(card["id"],) for card in result])
    return result


if __name__=="__main__":
    import integrations
    import system_status
    import easylist
    db = sqlite3.connect(runtime.DB, timeout=15)
    try:
        easylist.update(db)
        day=today(db)
        failures=refresh(db,day)
        if db.total_changes:
            (runtime.DB.parent/"display.request").touch()
        with db:
            integrations.write(db,"daily_status",dict(day=day.isoformat(),failed=failures))
        system_status.check_release(runtime.DB.parent, int(time.time()))
        sys.exit(1 if failures else 0)
    finally:
        db.close()
