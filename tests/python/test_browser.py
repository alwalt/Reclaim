from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sqlite3
import time
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import app
import browser
import daily
import weather_public as public
import network


class DisplayTests(unittest.TestCase):
    @patch.dict(browser.runtime.SOURCES,highlight=True)
    def test_projection_and_rotation(self):
        with sqlite3.connect(':memory:') as db:
            db.row_factory=sqlite3.Row
            db.executescript(app.SCHEMA+daily.SCHEMA)
            for i in range(19):
                db.execute("""INSERT INTO cards(identity,source,external_id,kind,body,byline,title,
                    answer,active) VALUES(?,?,?,?,?,?,?,?,?)""",
                    (str(i),'manual' if i==16 else 'readwise','private',
                    'quote' if i==17 else 'highlight',str(i),'Author','Book','private',i!=18))
            writes=db.total_changes
            first=browser.snapshot(db,0)['cards']
            second=browser.snapshot(db,21600)['cards']
            self.assertEqual(len(first),8)
            self.assertEqual({c['body'] for c in first+second},{str(i) for i in range(16)})
            self.assertEqual(set(first[0]),{'kind','body','title','by'})
            self.assertEqual(db.total_changes,writes)

    def test_profile_filter(self):
        with TemporaryDirectory() as directory:
            path=Path(directory)/"cards.json"
            data=dict(deployment=browser.runtime.DISPLAY_ID,generated=time.time(),
                      profiles=browser.preferences.PROFILE_DEFAULTS,
                      policy=dict(weather=True,mix="interleave",weights={}),
                      cards=[dict(kind=k) for k in ("highlight","history","word","wikipedia")])
            path.write_text(json.dumps(data))
            with patch.object(public,"DISPLAY",path), patch.object(public,"allowed",return_value=True), TestClient(public.app) as client:
                work=client.get("/cards?profile=work").json()
                self.assertEqual([c["kind"] for c in work["cards"]],["history","word"])
                self.assertFalse(work["policy"]["weather"])
                self.assertEqual(client.get("/cards?profile=work&known="+work["version"]).status_code,204)
                self.assertEqual(work["dashboard_port"],network.current["port"])
                with patch.dict(network.current,port=19443):
                    changed=client.get("/cards?profile=work&known="+work["version"]).json()
                    self.assertEqual(changed["dashboard_port"],19443)
                    self.assertNotEqual(work["version"],changed["version"])
                kitchen=client.get("/cards?profile=kitchen&known="+work["version"]).json()
                self.assertEqual(kitchen["cards"],[dict(kind="highlight")])
                self.assertTrue(kitchen["policy"]["weather"])
                data["policy"]["weather"]=False
                data["cards"]=data["cards"][1:]
                path.write_text(json.dumps(data))
                kitchen=client.get("/cards?profile=kitchen").json()
                self.assertEqual(kitchen["cards"],[])
                self.assertFalse(kitchen["policy"]["weather"])
                gone=client.get("/cards?profile=deleted")
                self.assertEqual(gone.status_code,404)
                self.assertNotIn("cards",gone.json())

    def test_network_and_routes(self):
        with TemporaryDirectory() as directory:
            path=Path(directory)/'cards.json'
            path.write_text(json.dumps(dict(deployment=browser.runtime.DISPLAY_ID,generated=time.time(),cards=[dict(kind='highlight'),dict(kind='word')])))
            with patch.object(public,'DISPLAY',path), TestClient(public.app) as client:
                for ip,status in [('127.0.0.1',200),('127.0.0.2',200),('192.0.2.2',403),
                                  ('198.51.100.4',403),('203.0.113.5',403)]:
                    with patch.object(public,'allowed',return_value=public.allowed(ip)):
                        r=client.get('/cards',headers={'X-Forwarded-For':'127.0.0.3'})
                        self.assertEqual(r.status_code,status)
                        if status==200:
                            self.assertEqual(client.get('/cards?highlights=false').json()['cards'],[dict(kind='word')])
                self.assertEqual(client.post('/cards').status_code,405)
                for url in ['/pair','/v1/cards','/Reclaim.user.js','/browser/claim','/docs']:
                    self.assertEqual(client.get(url).status_code,404)
