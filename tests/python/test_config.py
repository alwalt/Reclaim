import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

import configure


class Deployment(unittest.TestCase):
    def test_version_format(self):
        from unittest.mock import patch
        with TemporaryDirectory() as temp, patch.object(configure, "ROOT", Path(temp)):
            for bad in ("v1.2.3", "1.2", "01.2.3", "1.2.3-beta", "1.2.3\n2.3.4"):
                Path(temp, "VERSION").write_text(bad)
                with self.assertRaises(ValueError):
                    configure.release_version()

    def test_invalid_settings(self):
        for section,key,value in [
            ("network","admin_subnets",["0.0.0.0/0"]),
            ("server","address","0.0.0.0"),
            ("server","port",8080),
            ("server","http_port",8443),
            ("server","http_port",False),
            ("server","require_setup_code","no"),
            ("server","hostname","bad;command"),
            ("weather","enabled","false"),
            ("database","path","/var/lib/reclaim/../bad.sqlite3"),
            ("location","timezone","../UTC"),
            ("location","city","City\n// @connect *"),
        ]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                c=configure.load(configure.EXAMPLE)
                c[section][key]=value
                configure.validate(c)
        with TemporaryDirectory() as temp:
            p=Path(temp)/"config.yaml"
            p.write_text(configure.EXAMPLE.read_text()+"\nserver: {}\n")
            with self.assertRaises(ValueError):
                configure.load(p)

    def test_auto(self):
        from unittest.mock import patch
        def detect(*addresses):
            replies=[[{"dev":"eth0"}],[{"addr_info":[dict(local=ip,prefixlen=prefix,scope="global") for ip,prefix in addresses]}]]
            with patch("subprocess.check_output",side_effect=map(json.dumps,replies)):
                return configure.automatic()
        c=detect(("10.20.30.40",26))
        self.assertEqual(c["network"]["admin_subnets"],["10.20.30.0/26"])
        self.assertFalse(c["weather"]["enabled"])
        self.assertFalse(c["server"]["require_setup_code"])
        self.assertIsNone(c["server"]["http_port"])
        for bad in [[],[("10.0.0.2",8)],[("8.8.8.8",24)],[("10.0.0.2",24),("10.0.0.3",24)]]:
            with self.assertRaises(ValueError):
                detect(*bad)

    def test_wizard(self):
        from unittest.mock import patch
        answers=["10.20.30.40","","","","10.20.30.0/24","","","","y"]
        with TemporaryDirectory() as tmp, patch("builtins.input",side_effect=answers):
            config=Path(tmp)/"new.yaml"
            configure.wizard(config)
            c=configure.load(config)
            self.assertEqual(config.stat().st_mode & 0o777,0o600)
            self.assertEqual(c["location"]["timezone"],"UTC")
            self.assertFalse(c["weather"]["enabled"])
            self.assertFalse(c["server"]["require_setup_code"])
            self.assertIsNone(c["server"]["http_port"])
            self.assertEqual(c["network"]["allowed_subnets"],["10.20.30.0/24"])
            with self.assertRaises(ValueError):
                configure.wizard(config)

    def test_other_installation(self):
        c=configure.load(configure.EXAMPLE)
        c["server"].update(address="10.66.0.7",hostname="reclaim.example",port=9443,display_port=9080,http_port=9081,require_setup_code=True)
        c["network"].update(admin_subnets=["10.66.0.0/24"],allowed_subnets=["10.66.1.0/24"])
        c["location"].update(city='Paris "Centre"',latitude=48.86,longitude=2.35,timezone="Europe/Paris")
        c["weather"].update(temperature_unit="celsius",wind_unit="kmh")
        c["database"]["path"]="/var/lib/reclaim-test/example.sqlite3"
        with TemporaryDirectory() as temp:
            out=Path(temp)
            configure.build(configure.validate(c),out)
            for f in out.iterdir():
                self.assertNotIn("@@",f.read_text(),f.name)
            self.assertEqual(c,json.loads((out/"deployment.json").read_text()))
            js=(out/"Reclaim.user.js").read_text()
            version = configure.release_version()
            self.assertIn(f"// @version      {version}\n", js)
            self.assertIn(f"const scriptVersion='{version}'", js)
            self.assertIn(f'version="{version}"', (out/"app.py").read_text())
            self.assertIn(f'RELEASE = "v{version}"', (out/"system_status.py").read_text())
            self.assertIn(f'data["userscript_version"]="{version}"', (out/"weather_public.py").read_text())
            self.assertRegex((out/"system_status.py").read_text(),r'RELEASE = "v[0-9]+\.[0-9]+\.[0-9]+"')
            self.assertIn("system_status.py",(out/"install.sh").read_text())
            self.assertIn("https://10.66.0.7:9443/Reclaim.user.js",js)
            self.assertIn("location.origin==='http://10.66.0.7:9081'",js)
            self.assertIn("serve.py http",(out/"reclaim-http.service").read_text())
            self.assertIn("http://10.66.0.7:9080",js)
            self.assertNotIn("10.66.1.0",js)
            self.assertIn(c["database"]["path"],(out/"reclaim-display.service").read_text())
            subprocess.run([sys.executable,"-B","-c", """
import runtime, app, weather, weather_public, dashboard
assert weather_public.allowed("10.66.1.42")
assert not weather_public.allowed("10.66.0.42")
assert runtime.HTTP_ORIGIN=="http://10.66.0.7:9081" and runtime.REQUIRE_SETUP_CODE
assert dashboard.ORIGIN=="https://10.66.0.7:9443"
links=dashboard.installation()
assert links["url"]=="https://10.66.0.7:9443/Reclaim.user.js"
assert links["preview"]=="http://10.66.0.7:9080/preview"
assert links["version"] and links["version"] in open("Reclaim.user.js").read()
assert weather.ZONE=="Europe/Paris" and weather.UNIT=="C" and weather.WIND=="km/h"
assert not runtime.SOURCES["highlight"]
assert runtime.DB.name=="example.sqlite3"
"""],cwd=temp,check=True)
