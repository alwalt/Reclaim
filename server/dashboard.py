"""LAN dashboard with short-lived, narrowly scoped sessions."""
import system_status
import hashlib
import re
import secrets
import time
from pathlib import Path
from threading import Lock
from fastapi import Request, HTTPException
from fastapi.responses import HTMLResponse
from starlette.concurrency import run_in_threadpool
import preferences as prefs
import integrations
import first_run
from daily import KINDS as daily_kinds
import runtime
import network

from runtime import ORIGIN, SERVER
PAGES={"/dashboard/system","/dashboard/network","/dashboard/setup","/dashboard/guide","/dashboard/integrations","/","/dashboard/login","/dashboard/settings","/dashboard/logout","/dashboard/password"}


def installation(ip=None):
    # Read the served file so System can detect incomplete upgrades.
    script=Path(__file__).with_name("Reclaim.user.js")
    try:
        with script.open(encoding="utf-8") as f:
            header=f.read(4096)
    except OSError:
        return None
    match=re.search(r"^//[ \t]+@version[ \t]+([0-9]+(?:\.[0-9]+)*)[ \t]*$",header,re.M)
    host=network.advertised(ip or SERVER["address"])
    return dict(version=match[1] if match else None,
                url=f"https://{host}:{network.current['port']}/Reclaim.user.js",
                preview="http://{}:{}/preview".format(host,network.current["display_port"]))


def derive(password, salt):
    return hashlib.scrypt(password.encode("utf-8"),salt=salt,n=32768,r=8,p=3,maxmem=64*1024**2,dklen=32)


async def fields(req,origin):
    if req.headers.get("origin")!=getattr(req.state,"origin",origin) or req.headers.get("content-type","").split(";")[0]!="application/json":
        raise HTTPException(403)
    try:
        data=await req.json()
        if not isinstance(data,dict) or not isinstance(data.get("password"),str) or len(data["password"].encode())>1024:
            raise ValueError
        return data
    except (ValueError,RecursionError):
        raise HTTPException(400,"Invalid sign-in data") from None


def register(api, database, private, directory, *, origin=ORIGIN):
    tickets={}
    sessions={}
    session_auth={}
    owners=set()
    failures={}
    hashing=Lock()
    dummy_salt=secrets.token_bytes(16)
    guard=Lock()

    def prune():
        for store in (tickets,sessions):
            for key in list(store):
                if store[key]<=time.monotonic():
                    del store[key]
                    session_auth.pop(key,None)
        owners.intersection_update(sessions)
        for address in list(failures):
            if failures[address][1]<=time.monotonic():
                del failures[address]

    def password_record():
        with database() as db:
            if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dashboard_auth'").fetchone():
                return None
            return db.execute("SELECT salt,digest FROM dashboard_auth WHERE id=1").fetchone()

    def username():
        with database() as db:
            return integrations.read(db,"admin_username","admin")

    def new_session(owner=False,verified=None):
        token=secrets.token_urlsafe(32)
        record=verified if verified is not None else password_record()
        sessions[token]=time.monotonic()+3600
        if origin!=ORIGIN:
            session_auth[token]=record[1] if record else None
        if owner:
            owners.add(token)
        return {"session":token,"owner":owner,"configured":record is not None}

    def require(req):
        if "origin" in req.headers and req.headers["origin"]!=getattr(req.state,"origin",origin):
            raise HTTPException(403)
        token=req.headers.get("x-reclaim-session")
        with guard:
            prune()
            if token not in sessions:
                raise HTTPException(401)
            if origin!=ORIGIN:
                record=password_record()
                if not record or session_auth.get(token)!=record[1]:
                    raise HTTPException(401)
        return token

    @api.get("/")
    def home():
        nonce=secrets.token_urlsafe(20)
        html=Path(__file__).with_name("dashboard.html").read_text().replace("NONCE_VALUE",nonce)
        html=html.replace("FIRST_RUN_FLAG","yes" if password_record() is None else "no")
        html=html.replace("SETUP_CODE_FLAG","yes" if runtime.REQUIRE_SETUP_CODE else "no")
        return HTMLResponse(html,headers={
            "Content-Security-Policy":f"default-src 'none'; connect-src 'self'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
            "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"})

    @api.post("/v1/dashboard-ticket",dependencies=private)
    def issue():
        token=secrets.token_urlsafe(32)
        with guard:
            prune()
            tickets[token]=time.monotonic()+90
        return {"ticket":token}

    def verify(address,data):
        # Serialize memory-intensive verification. Throttle failed attempts by source.
        with hashing:
            with guard:
                prune()
                count,until=failures.get(address,(0,time.monotonic()+300))
                if count>=5:
                    raise HTTPException(429,"Too many attempts. Try again in five minutes.")
            record=password_record()
            candidate=derive(data["password"],record[0] if record else dummy_salt)
            valid=secrets.compare_digest(candidate,record[1] if record else bytes(32))
            with guard:
                if not record or not valid or data.get("username")!=username():
                    failures[address]=(count+1,until)
                    raise HTTPException(401,"Incorrect username or password.")
                failures.pop(address,None)
                return new_session(verified=record)

    @api.post("/dashboard/login")
    async def login(req:Request):
        if req.headers.get("origin")!=getattr(req.state,"origin",origin):
            raise HTTPException(403)
        ticket=req.headers.get("x-reclaim-ticket")
        if ticket is not None:
            with guard:
                prune()
                if not tickets.pop(ticket,None):
                    raise HTTPException(401)
                return new_session(owner=True)
        data=await fields(req,origin)
        return await run_in_threadpool(verify,req.client.host,data)

    def replace_password(token,password,code=None,name="admin"):
        invalid="Setup code invalid, expired or already used." if runtime.REQUIRE_SETUP_CODE else "An administrator already exists. Reload to sign in."
        with hashing:
            if token is None:
                with database() as db:
                    if not first_run.valid(db,code):
                        raise HTTPException(403,invalid)
            salt=secrets.token_bytes(16)
            digest=derive(password,salt)
            with guard:
                prune()
                if token is not None and token not in owners:
                    raise HTTPException(403)
                with database(True) as db:
                    # Recheck within the write transaction in case the console rotated the code.
                    if token is None and not first_run.valid(db,code):
                        raise HTTPException(403,invalid)
                    if not first_run.configured(db):
                        integrations.write(db,"admin_username",name)
                        integrations.write(db,"guide","cards")
                    db.execute("DELETE FROM integrations WHERE name='setup_code'")
                    db.execute("CREATE TABLE IF NOT EXISTS dashboard_auth(id INTEGER PRIMARY KEY CHECK(id=1), salt BLOB NOT NULL,digest BLOB NOT NULL)")
                    db.execute("INSERT OR REPLACE INTO dashboard_auth VALUES (1,?,?)",(salt,digest))
                sessions.clear()
                session_auth.clear()
                owners.clear()
                tickets.clear()
                failures.clear()
        return {"ok":True}

    @api.post("/dashboard/setup")
    async def setup(req:Request):
        data=await fields(req,origin)
        password=data["password"]
        if len(password)<15 or not password.strip():
            raise HTTPException(422,"Choose a password with at least 15 characters.")
        name=data.get("username","admin")
        if not isinstance(name,str) or not name.isprintable() or not 1<=len(name.strip())<=64:
            raise HTTPException(422,"Choose a username between 1 and 64 characters.")
        return await run_in_threadpool(replace_password,None,password,data.get("code"),name.strip())

    @api.post("/dashboard/guide")
    async def guide(req:Request):
        require(req)
        if req.headers.get("origin")!=getattr(req.state,"origin",origin):
            raise HTTPException(403)
        try:
            step=(await req.json())["step"]
            if step not in ("cards","weather","readwise","browser","done"):
                raise ValueError
        except (ValueError,KeyError,TypeError,RecursionError):
            raise HTTPException(422,"Invalid setup step.") from None
        with database(True) as db:
            if not first_run.configured(db):
                raise HTTPException(409,"Set an admin password first.")
            integrations.write(db,"guide",step)
        return {"step":step}

    @api.post("/dashboard/password")
    async def set_password(req:Request):
        token=require(req)
        with guard:
            if token not in owners:
                raise HTTPException(403,"Use the one-time administrator recovery link to set a password.")
        data=await fields(req,origin)
        if len(data["password"])<15 or not data["password"].strip():
            raise HTTPException(422,"Choose a password with at least 15 characters.")
        return await run_in_threadpool(replace_password,token,data["password"])

    @api.post("/dashboard/logout")
    def logout(req:Request):
        token=require(req)
        with guard:
            sessions.pop(token,None)
            session_auth.pop(token,None)
            owners.discard(token)
        return {"ok":True}

    def state(db,req):
        revision,config=prefs.load(db)
        day=prefs.learning_day(config,time.time()).isoformat()
        counts=dict(db.execute("SELECT kind,count(*) FROM daily_cards WHERE day=? GROUP BY kind",(day,)))
        counts["highlight"]=db.execute("SELECT count(*) FROM cards WHERE active=1 AND source='readwise' AND kind='highlight'").fetchone()[0]
        status=dict(db.execute("SELECT name,fetched FROM weather_cache_v2"))
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='readwise_state'").fetchone():
            row=db.execute("SELECT since FROM readwise_state WHERE id=1").fetchone()
            if row:
                status["readwise"]=row[0]
        path=Path("/var/cache/reclaim-display/cards.json")
        try:
            status["display"]=int(path.stat().st_mtime)
        except OSError:
            pass
        return dict(username=integrations.read(db,"admin_username","admin"),
                    placement=integrations.read(db,"easylist_status",{}),
                    guide=integrations.read(db,"guide","done"),installation=installation(network.address(req)),
                    network=network.info(req) if runtime.LIVE and origin==ORIGIN else None,
                    profiles=prefs.profiles(db),integrations=integrations.status(directory,db),
                    config=config,revision=revision,counts=counts,status=status,day=day,
                    choices=prefs.CHOICES,defaults=prefs.DEFAULTS)

    @api.get("/dashboard/system")
    def system(req: Request):
        require(req)
        with database() as db:
            return system_status.report(db, directory, state(db, req), int(time.time()))

    @api.post("/dashboard/integrations")
    async def manage(req:Request):
        require(req)
        if req.headers.get("origin")!=getattr(req.state,"origin",origin) or req.headers.get("content-type","").split(";")[0]!="application/json":
            raise HTTPException(403)
        try:
            payload=await req.json()
        except (ValueError,RecursionError):
            raise HTTPException(400,"Invalid request.") from None
        return await run_in_threadpool(integrations.perform,directory,database,payload)

    @api.post("/dashboard/network")
    async def save_network(req:Request):
        require(req)
        if (not runtime.LIVE or origin!=ORIGIN or req.headers.get("origin")!=req.state.origin
                or req.headers.get("content-type","").split(";")[0]!="application/json"):
            raise HTTPException(403)
        try:
            data=await req.json()
            ip=network.address(req)
            changed=await run_in_threadpool(network.save,data,ip,req.client.host)
        except (ValueError,TypeError,RecursionError) as exc:
            raise HTTPException(422,str(exc)) from None
        return dict(changed=changed,url=f"https://{data['hostname'] or ip}:{data['port']}/")

    @api.get("/dashboard/settings")
    def get_settings(req:Request):
        require(req)
        with database() as db:
            return state(db,req)

    @api.post("/dashboard/settings")
    async def save(req:Request):
        require(req)
        try:
            payload=await req.json()
            config=prefs.validate(payload["config"])
            if "profiles" in payload:
                prefs.validate_profiles(payload["profiles"])
            if "weather" in payload:
                try:
                    integrations.validate(payload["weather"])
                    if payload["weather"]["enabled"]!=config["show_weather"]:
                        raise ValueError
                except ValueError:
                    raise HTTPException(422,"Check the city, coordinates, time zone and units.") from None
            revision=payload["revision"]
            if type(revision) is not int:
                raise ValueError("Invalid revision")
        except (ValueError,TypeError,KeyError) as exc:
            raise HTTPException(422,str(exc)) from exc
        import json
        with database(True) as db:
            previous_revision,previous=prefs.load(db)
            if previous_revision!=revision:
                raise HTTPException(409,"Another window saved changes. Reload settings before saving.")
            if "profiles" in payload:
                integrations.write(db,"profiles",payload["profiles"])
            forecast=integrations.forecast(db)
            desired=payload.get("weather",{**forecast,"enabled":config["show_weather"]})
            changed=desired!=forecast
            if changed:
                integrations.write(db,"weather",desired)
            db.execute("INSERT OR REPLACE INTO preferences VALUES(1,?,?)",(revision+1,json.dumps(config)))
            result=state(db,req)
        now=time.time()
        if (config["easylist"]!=previous["easylist"] or prefs.learning_day(previous,now)!=prefs.learning_day(config,now)
                or any(config[k]>previous[k] for k in daily_kinds)):
            (directory/"daily.request").touch()
        (directory/"display.request").touch()
        if changed:
            (directory/"weather.request").write_text(str(time.time_ns()))
        return result
