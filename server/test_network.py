from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import socket
import unittest

from fastapi.testclient import TestClient
import app
import configure
import network
import runtime
import test_dashboard


class Network(unittest.TestCase):
    def test_validation(self):
        for invalid in [dict(hostname="bad/path"),dict(hostname="foo:8800"),dict(hostname="evil\n//"),
                        dict(port=1),dict(display_port=8443),dict(bind="0.0.0.0"),
                        dict(allowed_subnets=["0.0.0.0/0"]),dict(admin_subnets=["10.0.0.0/8"])]:
            with self.assertRaises(ValueError):
                network.validate(dict(network.DEFAULTS,**invalid))

    def test_changes(self):
        with TemporaryDirectory() as temp, patch.object(network,"FILE",Path(temp)/"settings.json"):
            def save(**kw):
                return network.save(dict(network.DEFAULTS,**kw),"127.0.0.1","127.0.0.2")
            self.assertFalse(save())
            with self.assertRaisesRegex(ValueError,"administrator"):
                save(admin_subnets=["127.0.0.1/32"])
            with self.assertRaisesRegex(ValueError,"local IP"):
                save(bind="127.0.0.5")
            with socket.socket() as busy:
                busy.bind(("127.0.0.1",0))
                with self.assertRaisesRegex(ValueError,"unavailable"):
                    save(display_port=busy.getsockname()[1])
            self.assertTrue(save(bind="*"))
            self.assertEqual(network.read()["bind"],"*")
            self.assertEqual(network.FILE.stat().st_mode & 0o777,0o644)

    def test_dhcp(self):
        script=configure.userscript(configure.load(configure.EXAMPLE))
        with patch.object(network,"current",dict(network.DEFAULTS,port=9043,display_port=9080)):
            changed=network.script(script,"192.168.1.46")
            self.assertIn("https://192.168.1.46:9043/Reclaim.user.js",changed)
            self.assertIn("http://192.168.1.46:9080",changed)
            self.assertIn("// @connect      192.168.1.46",changed)
            self.assertNotIn("127.0.0.1:8080",changed)


class Listener(unittest.TestCase):
    setUp=test_dashboard.Dashboard.setUp

    def test_validated_origin(self):
        url="https://127.0.0.2:8443"
        with patch.object(runtime,"LIVE",True),TestClient(app.create_app(self.path,self.path),base_url=url) as client:
            self.assertEqual(client.get("/").status_code,200)
            self.assertEqual(client.get("/",headers={"Host":"external.example:8443"}).status_code,403)
            self.assertEqual(client.post("/dashboard/network",headers={"Origin":url},json={}).status_code,401)
            ticket=client.post("/v1/dashboard-ticket",headers=self.admin,json={}).json()["ticket"]
            h={"Origin":url,"X-Reclaim-Ticket":ticket}
            self.assertEqual(client.post("/dashboard/login",headers={**h,"Origin":"https://external.example"}).status_code,403)
            token=client.post("/dashboard/login",headers=h).json()["session"]
            data=client.get("/dashboard/settings",headers={"X-Reclaim-Session":token}).json()
            self.assertEqual(data["network"]["address"],"127.0.0.2")
