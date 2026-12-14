import sqlite3
import unittest
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from app import create_app
import daily

DAY = date(2026,12,13)

def fake(url):
    if "wiktionary" in url:
        return {"parse":{"text":'<span id="WOTD-rss-title">vivid</span><div id="WOTD-rss-description"><ol><li>Bright &amp; <b>clear</b>.</li><li>Another sense</li></ol></div>'}}
    if "onthisday" in url:
        return {"events":[{"text":"An event "+str(i),"year":1990+i} for i in range(10)]}
    return {"query":{"pages":[{"title":"Page "+str(i),"extract":"An introductory paragraph with some interesting details here about the subject."} for i in range(10)]}}


class Daily(unittest.TestCase):
    def test_retry_and_rollover(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.row_factory=sqlite3.Row
        def broken(url):
            if "wiktionary" in url:
                raise TimeoutError()
            return fake(url)
        self.assertEqual(daily.refresh(db,DAY,broken),["word"])
        self.assertEqual(len(daily.read(db,DAY)),10)
        requests=[]
        self.assertFalse(daily.refresh(db,DAY,lambda url: requests.append(url) or fake(url)))
        self.assertEqual(len(requests),1)
        self.assertEqual(daily.read(db,DAY)[0]["body"],"Bright & clear.")
        self.assertEqual(daily.read(db,DAY+timedelta(days=1)),[])
        self.assertFalse(daily.refresh(db,DAY,None))
        self.assertEqual(len(daily.read(db,DAY)),11)

    def test_api(self):
        with TemporaryDirectory() as folder, patch.object(daily,"today",return_value=DAY):
            base=Path(folder)
            for role in ("admin","reader"):
                (base/(role+".key")).write_text(role*10)
            headers={"Authorization":"Bearer "+"reader"*10}
            with TestClient(create_app(base,base)) as c:
                db=sqlite3.connect(base/"library.sqlite3")
                self.addCleanup(db.close)
                daily.refresh(db,DAY,fake)
                self.assertEqual(c.get("/v1/daily").status_code,401)
                c.headers.update(headers)
                self.assertEqual(len(c.get("/v1/daily").json()["cards"]),11)
                self.assertEqual(len(c.get("/v1/daily?kind=history").json()["cards"]),5)
                self.assertEqual(c.get("/v1/daily?kind=private").status_code,422)
                self.assertEqual(c.post("/v1/draw",json={}).json()["cards"],[])
                for kind in daily.KINDS:
                    payload={"kind":kind,"count":10,"cooldown_hours":1}
                    batch=c.post("/v1/draw",json=payload).json()["cards"]
                    self.assertEqual(len(batch),1 if kind=="word" else 5)
                    self.assertTrue(all(r["url"].startswith(("https://en.wikipedia.org/wiki/","https://en.wiktionary.org/wiki/")) for r in batch))
                    self.assertEqual(c.post("/v1/draw",json=payload).json()["cards"],[])
