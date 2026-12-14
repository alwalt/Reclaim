import json
from pathlib import Path
import ssl
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import configure
import network_repair as repair
import listener_repair


class NetworkRepair(unittest.TestCase):
    def setUp(self):
        self.config = configure.load(configure.EXAMPLE)
        self.config["server"].update(address="192.168.5.3", hostname="reclaim.home.arpa")
        self.config["network"]["admin_subnets"] = ["192.168.5.0/24"]

    def test_cli(self):
        with TemporaryDirectory() as tmp,patch.object(repair,"DOCKER",False),patch.object(
                repair.configure,"load",return_value=self.config),patch.object(
                repair,"local_ips",return_value={"192.168.5.4"}),patch(
                "sys.argv",["network_repair.py","--output",tmp,"ip"]):
            repair.main()
            self.assertEqual(json.loads(Path(tmp,"deployment.json").read_text())["server"]["address"],"192.168.5.4")

    def test_move(self):
        original = json.dumps(self.config["network"])
        with patch.object(repair,"local_ips",return_value={"192.168.5.4","10.0.0.4"}):
            self.assertEqual(repair.follow_lan(self.config)["server"]["address"], "192.168.5.4")
        self.assertEqual(original,json.dumps(self.config["network"]))
        with patch.object(repair,"local_ips",return_value={"192.168.5.4","192.168.5.5"}):
            self.assertEqual(repair.follow_lan(self.config)["server"]["address"], "192.168.5.4")

    def test_ambiguous_and_different_lan(self):
        for ips in [{"192.168.5.4","192.168.5.5"},{"10.0.0.4"},set()]:
            with patch.object(repair,"local_ips",return_value=ips), self.assertRaises(ValueError):
                repair.follow_lan(self.config)

    def test_name(self):
        with patch("socket.getaddrinfo",return_value=[(0,0,0,0,("192.168.5.3",0))]):
            repair.choose_name(self.config,"reclaim.home.arpa")
        with patch("socket.getaddrinfo",return_value=[(0,0,0,0,("192.168.5.9",0))]), self.assertRaises(ValueError):
            repair.choose_name(self.config,"wrong.home.arpa")

    def test_settings_preserved(self):
        with TemporaryDirectory() as tmp,patch("os.geteuid",return_value=10001):
            file = Path(tmp)/"settings.json"
            settings = dict(bind="192.168.5.2",port=9999,admin_subnets=["192.168.5.5/32"])
            file.write_text(json.dumps(settings))
            listener_repair.retarget(file,"reclaim.home.arpa",self.config["server"],{})
            self.assertEqual(json.loads(file.read_text()),dict(settings,bind="192.168.5.3",hostname="reclaim.home.arpa"))
            listener_repair.retarget(file,"ip",self.config["server"],{})
            self.assertEqual(json.loads(file.read_text())["hostname"],"")

    def test_certificate_backup(self):
        with TemporaryDirectory() as tmp:
            keys=Path(tmp)
            for name in ("server.crt","server.key"):
                (keys/name).write_text("old")
            repair.renew(self.config["server"],keys)
            ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(keys/"server.crt",keys/"server.key")
            self.assertEqual(next(keys.glob("prior-tls-*/server.key")).read_text(),"old")
