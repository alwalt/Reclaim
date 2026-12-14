import secrets
import sqlite3
import unittest
from unittest.mock import patch

import app
from fastapi.testclient import TestClient
import first_run
import runtime
import test_dashboard


class Setup(unittest.TestCase):
    setUp=test_dashboard.Dashboard.setUp

    def issue(self):
        with sqlite3.connect(self.path/runtime.DB.name) as db:
            return first_run.issue(db)

    def claim(self,code,password):
        return self.client.post("/dashboard/setup",headers=self.origin,json=dict(code=code,password=password))

    def login(self,password):
        r=self.client.post("/dashboard/login",headers=self.origin,json=dict(username="admin",password=password))
        self.assertEqual(r.status_code,200)
        self.assertFalse(r.json()["owner"])
        return {**self.origin,"X-Reclaim-Session":r.json()["session"]}

    def test_simple_setup(self):
        self.assertIn('data-code="no"',self.client.get("/").text)
        self.assertIsNone(self.issue())
        data=dict(username="household",password=secrets.token_urlsafe(24))
        setup="/dashboard/setup"
        self.assertEqual(self.client.post(setup,json=data).status_code,403)
        self.assertEqual(self.client.post(setup,headers=self.origin,json=dict(data,username=" ")).status_code,422)
        self.assertEqual(self.client.post(setup,headers=self.origin,json=data).status_code,200)
        self.assertEqual(self.client.post(setup,headers=self.origin,json=data).status_code,403)
        self.assertEqual(self.client.post("/dashboard/login",headers=self.origin,json=dict(data,username="admin")).status_code,401)
        self.assertEqual(self.client.post("/dashboard/login",headers=self.origin,json=data).status_code,200)

    def test_http_opt_in(self):
        with self.assertRaises(RuntimeError):
            app.create_app(self.path,http=True)
        data=dict(username="admin",password=secrets.token_urlsafe(24))
        origin={"Origin":"http://127.0.0.1:8081"}
        with patch.object(runtime,"HTTP_ORIGIN",origin["Origin"]), TestClient(app.create_app(self.path,http=True)) as client:
            self.assertEqual(client.get("/Reclaim.user.js").status_code,404)
            self.assertEqual(client.get("/v1/stats",headers=self.admin).status_code,404)
            self.assertEqual(client.post("/dashboard/login",headers={"X-Reclaim-Ticket":"no"}).status_code,404)
            self.assertEqual(client.get("/dashboard/settings").status_code,401)
            self.assertEqual(client.post("/dashboard/setup",headers=self.origin,json=data).status_code,403)
            self.assertEqual(client.post("/dashboard/setup",headers=origin,json=data).status_code,200)
            h={**origin,"X-Reclaim-Session":client.post("/dashboard/login",headers=origin,json=data).json()["session"]}
            self.assertEqual(client.get("/dashboard/settings",headers=h).status_code,200)
            self.assertEqual(self.client.get("/dashboard/settings",headers=h).status_code,403)
            owner=test_dashboard.Dashboard.session(self)
            self.assertEqual(self.client.post("/dashboard/password",headers=owner,json={"password":secrets.token_urlsafe(24)}).status_code,200)
            self.assertEqual(client.get("/dashboard/settings",headers=h).status_code,401)

    @patch.object(runtime,"REQUIRE_SETUP_CODE",True)
    def test_single_use(self):
        secret=secrets.token_urlsafe(24)
        c=self.client
        self.assertIn('data-first="yes"',c.get("/").text)
        self.assertEqual(self.claim("",secret).status_code,403)
        old=self.issue()
        code=self.issue()
        self.assertNotIn(code,c.get("/").text)
        self.assertEqual(self.claim(old,secret).status_code,403)
        self.assertEqual(self.claim(code,"short").status_code,422)
        self.assertEqual(c.post("/dashboard/setup",json=dict(code=code,password=secret)).status_code,403)
        with patch("first_run.time.time",return_value=10**12):
            self.assertEqual(self.claim(code,secret).status_code,403)
        self.assertEqual(self.claim(code,secret).status_code,200)
        self.assertIn('data-first="no"',c.get("/").text)
        self.assertIsNone(self.issue())
        self.assertEqual(self.claim(code,secrets.token_urlsafe(24)).status_code,403)
        h=self.login(secret)
        self.assertEqual(c.get("/dashboard/settings",headers=h).json()["guide"],"cards")
        self.assertEqual(c.post("/dashboard/guide",json=dict(step="done")).status_code,401)
        self.assertEqual(c.post("/dashboard/guide",headers=h,json=dict(step="invalid")).status_code,422)
        for step in ("readwise","browser","done"):
            self.assertEqual(c.post("/dashboard/guide",headers=h,json=dict(step=step)).status_code,200)
            h=self.login(secret)
            self.assertEqual(c.get("/dashboard/settings",headers=h).json()["guide"],step)

    def test_upgrade_and_weather(self):
        password=secrets.token_urlsafe(24)
        self.assertEqual(self.claim(self.issue(),password).status_code,200)
        with sqlite3.connect(self.path/runtime.DB.name) as db:
            db.execute("DELETE FROM integrations WHERE name='guide'")
        h=self.login(password)
        state=self.client.get("/dashboard/settings",headers=h).json()
        self.assertEqual(state["guide"],"done")
        weather=dict(state["integrations"]["weather"],city="Austin",latitude=30.2,longitude=-97.7)
        payload=dict(config=state["config"],revision=state["revision"],weather=weather)
        url="/dashboard/settings"
        bad=dict(payload,weather=dict(weather,latitude=300))
        self.assertEqual(self.client.post(url,headers=h,json=bad).status_code,422)
        result=self.client.post(url,headers=h,json=payload).json()
        self.assertEqual(result["integrations"]["weather"],weather)
        self.assertEqual(result["profiles"],state["profiles"])
        self.assertEqual(self.client.post(url,headers=h,json=payload).status_code,409)
