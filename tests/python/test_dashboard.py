from pathlib import Path
import json
import sqlite3
from tempfile import TemporaryDirectory
from unittest.mock import patch
import unittest
from datetime import datetime
from fastapi.testclient import TestClient
import app, browser, dashboard, daily, preferences, weather
from test_daily import fake
from test_weather import fixture


class Dashboard(unittest.TestCase):
    def setUp(self):
        self.path=Path(self.enterContext(TemporaryDirectory()))
        for role in ('admin','reader'):
            (self.path/(role+'.key')).write_text(role*10)
        self.client=self.enterContext(TestClient(app.create_app(self.path,self.path)))
        self.admin={'Authorization':'Bearer '+'admin'*10}
        self.origin={'Origin':dashboard.ORIGIN}

    def session(self):
        ticket=self.client.post('/v1/dashboard-ticket',headers=self.admin,json={}).json()['ticket']
        headers={**self.origin,'X-Reclaim-Ticket':ticket}
        result=self.client.post('/dashboard/login',headers=headers)
        self.assertEqual(result.status_code,200)
        self.assertEqual(self.client.post('/dashboard/login',headers=headers).status_code,401)
        return {**self.origin,'X-Reclaim-Session':result.json()['session']}

    def test_permissions(self):
        c=self.client
        self.assertEqual(c.get('/').status_code,200)
        self.assertEqual(c.get('/dashboard/settings').status_code,401)
        self.assertEqual(c.post('/v1/dashboard-ticket',headers={'Authorization':'Bearer '+'reader'*10},json={}).status_code,403)
        h=self.session()
        self.assertEqual(c.get('/v1/cards',headers=h).status_code,401)
        self.assertEqual(c.post('/dashboard/settings',headers={**h,'Origin':'http://example.org'},json={}).status_code,403)
        self.assertEqual(c.post('/dashboard/logout',headers=h).status_code,200)
        self.assertEqual(c.get('/dashboard/settings',headers=h).status_code,401)
        h=self.session()
        with patch('dashboard.time.monotonic',return_value=10**12):
            self.assertEqual(c.get('/dashboard/settings',headers=h).status_code,401)

    def test_password(self):
        import secrets
        c=self.client
        owner=self.session()
        password=secrets.token_urlsafe(24)
        credentials=dict(username="admin",password=password)
        def login(user="admin",secret=password):
            return c.post("/dashboard/login",headers=self.origin,json=dict(username=user,password=secret))
        self.assertEqual(login().status_code,401)
        self.assertEqual(c.post("/dashboard/password",headers=self.origin,json=credentials).status_code,401)
        self.assertEqual(c.post("/dashboard/password",headers=owner,json={"password":"short"}).status_code,422)
        self.assertEqual(c.post("/dashboard/password",headers=owner,json=credentials).status_code,200)
        self.assertEqual(c.get("/dashboard/settings",headers=owner).status_code,401)
        self.assertEqual(c.post("/dashboard/login",json=credentials).status_code,403)
        self.assertEqual(login(user="other").status_code,401)
        self.assertEqual(login(secret="wrong").status_code,401)
        session=login().json()
        self.assertFalse(session["owner"])
        headers={**self.origin,"X-Reclaim-Session":session["session"]}
        self.assertEqual(c.get("/dashboard/settings",headers=headers).status_code,200)
        self.assertEqual(c.get("/v1/cards",headers=headers).status_code,401)
        self.assertEqual(c.post("/dashboard/password",headers=headers,json=credentials).status_code,403)
        with TestClient(app.create_app(self.path,self.path)) as restarted:
            self.assertEqual(restarted.post("/dashboard/login",headers=self.origin,json=credentials).status_code,200)
        new_password=secrets.token_urlsafe(24)
        self.assertEqual(c.post("/dashboard/password",headers=self.session(),json={"password":new_password}).status_code,200)
        self.assertEqual(c.get("/dashboard/settings",headers=headers).status_code,401)
        self.assertEqual(login().status_code,401)
        self.assertEqual(login(secret=new_password).status_code,200)
        for _ in range(5):
            self.assertEqual(login(secret="wrong").status_code,401)
        self.assertEqual(login(secret=new_password).status_code,429)
        with patch("dashboard.time.monotonic",return_value=10**12):
            self.assertEqual(login(secret=new_password).status_code,200)

    @patch.dict(browser.runtime.SOURCES,highlight=True)
    def test_change(self):
        h=self.session()
        url='/dashboard/settings'
        state=self.client.get(url,headers=h).json()
        self.assertEqual(state['config'],preferences.DEFAULTS)
        def save(**options):
            return self.client.post(url,headers=h,json=dict(revision=0,config={**state['config'],**options}))
        for bad in [dict(batch=999),dict(forecast=1),dict(air=True),dict(word_weight=20),dict(extra='x')]:
            self.assertEqual(save(**bad).status_code,422)
        self.assertEqual(save(batch=3,history=2,wikipedia=8,rotation=2,mix="weighted",forecast=60).status_code,200)
        self.assertEqual(save(batch=4).status_code,409)
        with sqlite3.connect(self.path/'library.sqlite3') as db:
            db.row_factory=sqlite3.Row
            now=1797200100
            day=preferences.learning_day(preferences.load(db)[1],now)
            daily.refresh(db,day,fake)
            for i in range(8):
                app.store(db,app.Card(body=str(i),source='readwise',external_id=str(i),kind='highlight'))
            snap=browser.snapshot(db,now)
            self.assertEqual(snap['policy']['mix'],'weighted')
            self.assertEqual(len(snap['cards']),14)
            self.assertEqual(sum(c['kind']=='highlight' for c in snap['cards']),3)
            self.assertEqual(snap['revision'],1)
            weather.refresh(db,fixture,now//3600*3600)
            self.assertEqual(weather.refresh(db,None,now//3600*3600+1800),[])
        self.assertEqual(self.client.get(url,headers=h).json()['config']['batch'],3)

    @patch.dict(browser.runtime.SOURCES, highlight=True)
    def test_shared_cards(self):
        headers=self.session()
        url="/dashboard/settings"
        state=self.client.get(url,headers=headers).json()
        now=1797200100
        def save(rev,**kw):
            r=self.client.post(url,headers=headers,json=dict(revision=rev,config={**state["config"],**kw}))
            self.assertEqual(r.status_code,200,r.text)
            return r.json()
        with sqlite3.connect(self.path/browser.runtime.DB.name) as db:
            db.row_factory=sqlite3.Row
            db.execute("INSERT INTO preferences VALUES(1,1,?)",(json.dumps({"batch":3}),))
            db.commit()
            self.assertTrue(preferences.load(db)[1]["show_weather"])
            daily.refresh(db,preferences.learning_day(state["config"],now),fake)
            with db:
                app.store(db,app.Card(body="sample",source="readwise",external_id="1",kind="highlight"))
            save(1,show_history=False,show_highlight=False)
            self.assertEqual({row["kind"] for row in browser.snapshot(db,now)["cards"]},{"word","wikipedia"})
            disabled=save(2,show_highlight=False,show_history=False,show_wikipedia=False,word=0,show_weather=False)
            self.assertFalse(disabled["integrations"]["weather"]["enabled"])
            self.assertTrue((self.path/"weather.request").exists())
            self.assertEqual(browser.snapshot(db,now)["cards"],[])
            self.assertFalse(browser.snapshot(db,now)["policy"]["weather"])
            self.assertEqual(weather.refresh(db,None,now),[])
            save(3)
            self.assertTrue(browser.snapshot(db,now)["policy"]["weather"])
            self.assertEqual({row["kind"] for row in browser.snapshot(db,now)["cards"]},{"word","history","wikipedia","highlight"})

    def test_profiles(self):
        h=self.session()
        url="/dashboard/settings"
        state=self.client.get(url,headers=h).json()
        self.assertEqual([p["id"] for p in state["profiles"]],["work","kitchen"])
        profile=dict(id="study",name="Study",sources=["word","history"])
        def save(items,revision=0):
            return self.client.post(url,headers=h,json=dict(revision=revision,config=state["config"],profiles=items))
        for invalid in [[profile,profile],[dict(profile,name="All shared")],[dict(profile,sources=[])],
                        [dict(profile,sources=["local"])],[dict(profile,id="all")]]:
            self.assertEqual(save(invalid).status_code,422)
        self.assertEqual(save([profile]).status_code,200)
        self.assertEqual(save([]).status_code,409)
        self.assertEqual(self.client.get(url,headers=h).json()["profiles"],[profile])
        with sqlite3.connect(self.path/browser.runtime.DB.name) as db:
            db.row_factory=sqlite3.Row
            self.assertEqual(browser.snapshot(db,1797200100)["profiles"],[profile])
        self.assertEqual(save([],1).json()["profiles"],[])

    def test_refresh_after_date_change(self):
        h=self.session()
        url="/dashboard/settings"
        state=self.client.get(url,headers=h).json()
        config=dict(state["config"],schedule_timezone="Pacific/Kiritimati")
        with patch("dashboard.prefs.learning_day",side_effect=[datetime(2026,12,14).date(),datetime(2026,12,13).date(),datetime(2026,12,14).date()]):
            self.assertEqual(self.client.post(url,headers=h,json=dict(revision=0,config=config)).status_code,200)
        for name in ("daily","display"):
            self.assertTrue((self.path/(name+".request")).exists())

    def test_schedule_zone(self):
        config=dict(preferences.DEFAULTS,schedule_timezone="Asia/Tokyo")
        utc=preferences.ZoneInfo("UTC")
        now=datetime(2026,12,13,20,tzinfo=utc).timestamp()
        self.assertEqual(str(preferences.learning_day(config,now)),"2026-12-14")
        self.assertEqual(preferences.readwise_slot(config,now),datetime(2026,12,13,19,tzinfo=utc).timestamp())
        for zone in ["Wrong/Zone","../UTC",""]:
            with self.assertRaises(ValueError):
                preferences.validate(dict(config,schedule_timezone=zone))

    def test_local_time(self):
        tz=preferences.ZONE
        now=datetime(2026,12,13,3,55,tzinfo=tz).timestamp()
        self.assertEqual(preferences.latest_slot(now,4,24),datetime(2026,12,12,4,tzinfo=tz).timestamp())
        self.assertEqual(preferences.latest_slot(now,4,6),datetime(2026,12,12,22,tzinfo=tz).timestamp())
