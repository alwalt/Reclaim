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
    def test_preview_hostname(self):
        with patch.object(public,"allowed",return_value=True), patch.object(public.runtime,"LIVE",True), patch.object(
                network,"current",dict(network.DEFAULTS,hostname="reclaim.home.arpa",display_port=8080)), TestClient(public.app) as client:
            target="http://reclaim.home.arpa:8080/preview"
            response=client.get("http://192.168.1.38:8080/preview/",follow_redirects=False)
            self.assertEqual(response.status_code,307)
            self.assertEqual(response.headers["Location"],target)
            self.assertIn("reclaim-preview-status",client.get(target,follow_redirects=False).text)
            with patch.object(public,"allowed",return_value=False):
                self.assertEqual(client.get(target).status_code,403)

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

    @patch.dict(browser.runtime.SOURCES,highlight=True)
    def test_shuffle_projection(self):
        with sqlite3.connect(':memory:') as db, TemporaryDirectory() as directory:
            db.row_factory=sqlite3.Row
            db.executescript(app.SCHEMA+daily.SCHEMA+browser.preferences.SCHEMA)
            db.execute("INSERT INTO preferences VALUES (1,1,?)",(json.dumps({"selection":"shuffle"}),))
            for i in range(44):
                db.execute("""INSERT INTO cards(identity,source,external_id,kind,body,byline,title,answer,active)
                    VALUES(?,?,?,?,?,?,?,?,?)""",(str(i),'manual' if i==43 else 'readwise','private',
                    'highlight',str(i),'Author','Book','private',i!=42))
            path=Path(directory)/'cards.json'
            path.write_text(json.dumps(browser.snapshot(db,int(time.time()))))
            with patch.object(public,'DISPLAY',path), patch.object(public,'allowed',return_value=True), TestClient(public.app) as client:
                def fetch(**params):
                    r=client.get('/cards',params=params)
                    self.assertEqual(r.status_code,200)
                    self.assertNotIn('_deck',r.text)
                    self.assertNotIn('private',r.text)
                    return r.json()
                self.assertEqual(len(fetch()['cards']),8)
                first=fetch(page=0)
                library=first['shuffle']['library']
                self.assertEqual(first['shuffle']['total'],42)
                rows=[fetch(page=n,library=library)['cards'] for n in range(3)]
                self.assertEqual([len(group) for group in rows],[20,20,2])
                self.assertEqual({c['body'] for group in rows for c in group},{str(i) for i in range(42)})
                self.assertNotEqual(first['cards'],fetch(page=0,cycle=1)['cards'])
                self.assertEqual(fetch(page=1,library='obsolete')['cards'],first['cards'])
                self.assertEqual(fetch(page=0,profile='work')['cards'],[])
                self.assertEqual(fetch(page=0,highlights=False)['cards'],[])
                self.assertEqual(fetch(page=0),first)
                self.assertEqual(client.get('/cards?page=0&known='+first['version']).status_code,204)
                self.assertEqual(client.get('/cards?page=-2').status_code,400)
                db.execute("UPDATE preferences SET data='{}'")
                self.assertNotIn('_deck',browser.snapshot(db,int(time.time())))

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
