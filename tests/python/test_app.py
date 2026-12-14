import unittest
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from fastapi.testclient import TestClient
from app import create_app


class Library(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)
        self.auth = {}
        for name in ("admin", "reader"):
            token=name*10
            (self.path/(name+".key")).write_text(token)
            self.auth[name]={"Authorization":"Bearer "+token}
        self.client=self.enterContext(TestClient(create_app(self.path,self.path)))

    def call(self,method,path,body=None,role="admin",status=200):
        res=self.client.request(method,"/v1/"+path,headers=self.auth[role],json=body)
        self.assertEqual(res.status_code,status,res.text)
        return res.json()

    def test_permissions(self):
        self.assertEqual(self.client.get("/health").json(),{"ok":True})
        self.assertEqual(self.client.get("/v1/cards").status_code,401)
        self.assertEqual(self.client.post("/v1/draw",json={}).status_code,401)
        for method,path,body in [("GET","cards",None),("POST","cards",{"body":"a"}),
                                 ("DELETE","cards/1",None),("POST","import",{"cards":[{"body":"a"}]})]:
            self.call(method,path,body,"reader",403)
        self.assertFalse(self.call("POST","draw",{},"reader")["cards"])
        self.assertIn("/v1/draw",self.call("GET","schema")["paths"])

    def test_import(self):
        c={"source":"readwise","external_id":"12","kind":"highlight","body":"quote"}
        batch={"cards":[c,c,{"body":"Second"}]}
        self.assertEqual(self.call("POST","import",batch),dict(created=2,updated=0,unchanged=1))
        self.call("PATCH","cards/1",{"active":False,"favorite":True})
        c["body"]="revised"
        self.assertEqual(self.call("POST","import",batch)["updated"],1)
        item=self.call("GET","cards/1")
        self.assertTrue(item["favorite"])
        self.assertEqual(item["body"],"revised")
        self.assertEqual([x["id"] for x in self.call("POST","draw",{"count":10},"reader")["cards"]],[2])
        self.call("POST","import",{"cards":[{"body":"Test"},{"body":"   "}]},status=422)
        with TestClient(create_app(self.path,self.path)) as c2:
            self.assertEqual(c2.get("/v1/stats",headers=self.auth["admin"]).json()["total"],2)

    def test_rotation(self):
        for x in ("one","two","three"):
            self.call("POST","cards",{"body":x})
        self.assertEqual(len({self.call("POST","draw",{},"reader")["cards"][0]["id"] for _ in range(3)}),3)
        self.assertFalse(self.call("POST","draw",{"cooldown_hours":1})["cards"])
        self.call("PATCH","cards/1",{"body":"two"},status=409)
        self.call("DELETE","cards/1")
        self.call("GET","cards/1",status=404)
        self.call("POST","cards",{"kind":"flashcard","body":"No answer"},status=422)
        self.call("POST","cards",{"kind":"flashcard","body":"Question","answer":"Answer"})
        self.assertEqual(self.call("GET","cards?after=2&limit=1")["cards"][0]["id"],3)
        self.assertEqual(self.call("POST","draw",{"kind":"flashcard"})["cards"][0]["answer"],"Answer")
