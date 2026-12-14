from pathlib import Path
from tempfile import TemporaryDirectory
import sqlite3
import unittest
from fastapi.testclient import TestClient
import weather
from app import create_app

NOW=1797200100

def fixture(url):
    if 'air-quality' in url:
        return {"current":{"time":NOW,"us_aqi":53}}
    if 'daily=' in url:
        series={k:[50]*8 for k in weather.DAILY.split(',')}
        series.update(time=[1797148800+86400*i for i in range(8)])
        return {"daily":series,"daily_units":{"temperature_2m_max":"°F"}}
    h={k:[44]*48 for k in weather.HOURLY.split(',')}
    h["time"]=[1797148800+3600*i for i in range(48)]
    return {"current":{"time":NOW,"temperature_2m":60},"current_units":{"temperature_2m":"°F"},"hourly":h}


class Weather(unittest.TestCase):
    def test_location_change(self):
        from unittest.mock import patch
        with sqlite3.connect(":memory:") as db:
            weather.refresh(db,fixture,NOW)
            with patch.object(weather.runtime,"WEATHER_ID","different"):
                self.assertNotIn("current",weather.snapshot(db,NOW))
                self.assertEqual(weather.refresh(db,fixture,NOW),[])
                self.assertIn("current",weather.snapshot(db,NOW))

    def test_cache(self):
        with sqlite3.connect(":memory:") as db:
            self.assertEqual(weather.refresh(db,fixture,NOW),[])
            current=weather.snapshot(db,NOW)
            self.assertEqual(len(current["days"]),7)
            self.assertEqual(len(current["hours"]),12)
            self.assertEqual(current["days"][0]["time"],1797148800)
            self.assertEqual(weather.refresh(db,None,NOW+1),[])
            def unavailable(url):
                raise TimeoutError()
            self.assertEqual(weather.refresh(db,unavailable,NOW+1800),["forecast"])
            data=weather.snapshot(db,NOW+2200)
            self.assertTrue(data["feeds"]["forecast"]["stale"])
            self.assertEqual(data["current"]["temperature_2m"],60)
            self.assertFalse(data["feeds"]["air"]["stale"])
            with self.assertRaises(ValueError):
                weather.normalize("air",{"current":{"time":NOW,"us_aqi":None}})

    def test_endpoint(self):
        with TemporaryDirectory() as folder:
            base=Path(folder)
            for role in ("admin","reader"):
                (base/(role+".key")).write_text(role*10)
            with TestClient(create_app(base,base)) as client:
                self.assertEqual(client.get("/v1/weather").status_code,401)
                client.headers.update({"Authorization":"Bearer "+"reader"*10})
                self.assertEqual(client.get("/v1/weather").status_code,503)
                with sqlite3.connect(base/"library.sqlite3") as db:
                    weather.refresh(db,fixture,NOW)
                data=client.get("/v1/weather").json()
                self.assertEqual(data["location"],weather.CITY)
                self.assertEqual(data["air"]["us_aqi"],53)
                self.assertEqual(data["unit"],"F")
