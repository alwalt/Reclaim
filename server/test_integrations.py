import unittest
import sqlite3
from unittest.mock import patch
import browser
import integrations
import readwise_sync
import test_dashboard
import weather
from test_weather import fixture, NOW


class Integrations(unittest.TestCase):
    setUp=test_dashboard.Dashboard.setUp
    session=test_dashboard.Dashboard.session
    url="/dashboard/integrations"

    @patch("readwise_sync.get")
    def test_connection(self,get):
        h=self.session()
        def action(name,**kw):
            return self.client.post(self.url,headers=h,json=dict(action=name,**kw))
        token="example-fake-token"
        self.assertEqual(self.client.post(self.url,json={}).status_code,401)
        self.assertEqual(self.client.post(self.url,headers={**h,"Origin":"https://wrong.example"},json={}).status_code,403)
        self.assertEqual(action("sync").status_code,409)
        self.assertEqual(action("connect",token="bad\nvalue").status_code,422)
        get.assert_not_called()
        result=action("connect",token=token)
        self.assertTrue(result.json()["connected"])
        get.assert_called_once_with(token,"auth/")
        key=integrations.key(self.path)
        self.assertEqual(key.stat().st_mode & 0o777,0o600)
        self.assertTrue((self.path/"readwise.request").is_file())
        self.assertNotIn(token,result.text)
        self.assertNotIn(token,self.client.get("/dashboard/settings",headers=h).text)
        get.side_effect=ValueError("sensitive")
        failure=action("connect",token="replacement")
        self.assertEqual(failure.status_code,422)
        self.assertNotIn("sensitive",failure.text)
        self.assertEqual(key.read_text(),token)
        with integrations.exclusive(self.path):
            self.assertEqual(action("disconnect").status_code,409)
        get.side_effect=None
        get.return_value=dict(results=[dict(user_book_id=8,highlights=[dict(id=3,text="example")])],nextPageCursor=None)
        with sqlite3.connect(self.path/browser.runtime.DB.name) as db:
            db.row_factory=sqlite3.Row
            self.assertEqual(readwise_sync.run(db,self.path)["created"],1)
            self.assertTrue((self.path/"display.request").exists())
            info=self.client.get("/dashboard/settings",headers=h).json()["integrations"]
            self.assertEqual(info["sync"],"completed")
            self.assertEqual(info["result"]["counts"]["created"],1)
            self.assertGreater(info["result"]["finished"],0)
            self.assertEqual(len(browser.snapshot(db,NOW)["cards"]),1)
            self.assertEqual(action("sync").json()["sync"],"queued")
            self.assertEqual(readwise_sync.run(db,self.path)["unchanged"],1)
            result=self.client.get("/dashboard/settings",headers=h).json()["integrations"]["result"]
            self.assertEqual(result["counts"]["created"],0)
            self.assertEqual(result["counts"]["unchanged"],1)
            self.assertIsNone(action("disconnect").json()["result"])
            self.assertFalse(key.exists())
            self.assertIsNone(readwise_sync.run(db,self.path))
            self.assertEqual(browser.snapshot(db,NOW)["cards"],[])
            self.assertEqual(db.execute("SELECT count(*) FROM cards").fetchone()[0],1)

    @patch("weather.download")
    def test_city_search(self,fetch):
        h=self.session()
        fetch.return_value={"results":[dict(name="Paris",admin1="Texas",country_code="US",latitude=33.66,longitude=-95.55,timezone="America/Chicago")]}
        def search(term):
            return self.client.post(self.url,headers=h,json=dict(action="locations",query=term))
        self.assertEqual(search("").status_code,422)
        fetch.assert_not_called()
        result=search("Paris").json()["places"][0]
        self.assertEqual(result["city"],"Paris, Texas, US")
        self.assertEqual(result["timezone"],"America/Chicago")
        self.assertFalse((self.path/"weather.request").exists())

    def test_weather(self):
        h=self.session()
        def save(**kw):
            return self.client.post(self.url,headers=h,json=dict(action="weather",weather={**cfg,**kw}))
        cfg=dict(city="Paris",latitude=48.86,longitude=2.35,timezone="Europe/Paris",
                 temperature_unit="celsius",wind_unit="kmh",enabled=True)
        for invalid in [dict(latitude=91),dict(timezone="../bad"),dict(enabled=1),dict(city="")]:
            self.assertEqual(save(**invalid).status_code,422)
        self.assertEqual(save().json()["weather"],cfg)
        self.assertTrue((self.path/"weather.request").exists())
        def fetch(url):
            self.assertIn("latitude=48.86",url)
            data=fixture(url)
            if "air-quality" not in url:
                self.assertIn("temperature_unit=celsius",url)
                for field in ("daily_units","current_units"):
                    if field in data:
                        data[field]=dict.fromkeys(data[field],"°C")
            return data
        with sqlite3.connect(self.path/browser.runtime.DB.name) as db:
            self.assertEqual(weather.refresh(db,fetch,NOW),[])
            data=weather.snapshot(db,NOW)
            self.assertEqual((data["unit"],data["location"],data["wind_unit"]),("C","Paris","km/h"))
            save(enabled=False)
            self.assertNotIn("current",weather.snapshot(db,NOW))
            self.assertEqual(weather.refresh(db,None,NOW),[])
