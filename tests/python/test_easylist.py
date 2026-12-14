import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import easylist
import integrations
import preferences
import runtime
import weather_public as public


def sample():
    return "[Adblock Plus 2.0]\n! Title: EasyList\n" + "\n".join(
        "##.ad-unit-"+str(i) for i in range(60))


class Community(unittest.TestCase):
    def test_fetch_identifies_client(self):
        with patch.object(easylist, "urlopen") as open_url:
            response = open_url.return_value.__enter__.return_value
            response.geturl.return_value = easylist.URL
            response.read.return_value = sample().encode()
            self.assertEqual(easylist.fetch(), sample())
            request = open_url.call_args.args[0]
            self.assertTrue(request.get_header("User-agent").startswith("Reclaim/"))

    def test_compile(self):
        data, stats = easylist.compile_rules(sample()+"""
site.test###ad-rail
site.test#@#.ad-unit-0
site.test##.navigation
site.test##div.ad-slot:has(a)
site.test##+js(remove)
##.ad-x,body
##.ad-x{display:none}
##.ad-x:hover
##.ad-unit-1
~else.test##.ad-other
""")
        self.assertEqual(stats["accepted"],60)
        self.assertEqual(data["groups"]["site.test"],["#ad-rail"])
        self.assertNotIn(".ad-unit-0",data["groups"][""])
        with self.assertRaises(ValueError):
            easylist.compile_rules("oops")

    def test_update_and_cache(self):
        with TemporaryDirectory() as tmp, sqlite3.connect(":memory:") as db, patch.object(
                runtime,"DB",Path(tmp)/"lib.sqlite3"):
            db.executescript(integrations.SCHEMA+preferences.SCHEMA)
            easylist.update(db,lambda: self.fail("disabled"))
            db.execute("INSERT INTO preferences VALUES(1,1,?)",(json.dumps({"easylist":True}),))
            easylist.update(db,sample)
            data=integrations.read(db,"easylist_data")
            self.assertTrue((Path(tmp)/"display.request").exists())
            easylist.update(db,lambda: self.fail("too soon"))
            with patch.object(easylist.time,"time",return_value=4000000000):
                easylist.update(db,lambda:"truncated")
            self.assertTrue(integrations.read(db,"easylist_status")["failed"])
            self.assertEqual(data,integrations.read(db,"easylist_data"))
            path=Path(tmp)/"cards.json"
            path.write_text(json.dumps(dict(deployment=runtime.DISPLAY_ID,generated=public.time.time(),
                cards=[],_placements=data)))
            with patch.object(public,"DISPLAY",path),patch.object(public,"allowed",return_value=True),TestClient(public.app) as client:
                self.assertNotIn("groups",client.get("/cards").text)
                first=client.get("/cards?placements=none").json()
                self.assertEqual(first["placements"],data)
                self.assertEqual(client.get("/cards",params={"placements":data["version"],"known":first["version"]}).status_code,204)
                self.assertNotIn("groups",client.get("/cards",params={"placements":data["version"]}).text)
