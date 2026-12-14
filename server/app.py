"""Reclaim single-household library. No personal content is logged."""
from contextlib import asynccontextmanager, contextmanager
import runtime
import network
import dashboard
import integrations
import preferences
import daily
import weather
import hashlib
import ipaddress
import json
from pathlib import Path
import secrets
import sqlite3
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import Response, JSONResponse
from fastapi.security import HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Kind = Literal["quote", "highlight", "reminder", "flashcard", "fact"]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=12000)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=512)]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Card(Model):
    kind: Kind = "quote"
    body: Text
    by: Short = ""
    title: Short = ""
    answer: Short = ""
    source: Annotated[str, StringConstraints(pattern=r"^[a-z0-9_-]{1,48}$")] = "manual"
    external_id: Short = ""

    @model_validator(mode="after")
    def validate_answer(self):
        if bool(self.answer) != (self.kind == "flashcard"):
            raise ValueError("Only flashcards require an answer")
        return self


class Update(Model):
    body: Text | None = None
    by: Short | None = None
    title: Short | None = None
    answer: Short | None = None
    favorite: bool | None = None
    active: bool | None = None


class Batch(Model):
    cards: list[Card] = Field(min_length=1, max_length=500)


DailyKind = Literal["word", "history", "wikipedia"]


class Draw(Model):
    count: int = Field(default=1, ge=1, le=50)
    kind: Kind | DailyKind | None = None
    favorites_only: bool = False
    cooldown_hours: int = Field(default=0, ge=0, le=87600)


SCHEMA = """
CREATE TABLE IF NOT EXISTS cards(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 identity TEXT NOT NULL UNIQUE,
 source TEXT NOT NULL, external_id TEXT NOT NULL,
 kind TEXT NOT NULL, body TEXT NOT NULL, byline TEXT NOT NULL,
 title TEXT NOT NULL, answer TEXT NOT NULL,
 favorite INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_served TEXT, times_served INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS rotation ON cards(active,last_served);
PRAGMA user_version=1;
"""
FIELDS = 'id,kind,body,byline AS "by",title,answer,favorite,active'
ADMIN_FIELDS = FIELDS + ',source,external_id,created_at,updated_at,last_served,times_served'


def identity(card):
    # Stable provider IDs allow edited highlights to replace earlier versions.
    parts = ([card.source, "id", card.external_id] if card.external_id else
             [card.source, "text", card.kind, card.body, card.by, card.title, card.answer])
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()


def serialize(row):
    if row is None:
        raise HTTPException(404, "Card not found")
    data = dict(row)
    for name in ("favorite", "active"):
        data[name] = bool(data[name])
    return data


def store(db, card):
    key = identity(card)
    existing = db.execute("SELECT id FROM cards WHERE identity=?", (key,)).fetchone()
    values = (card.kind, card.body, card.by, card.title, card.answer)
    if existing:
        result = db.execute("""UPDATE cards SET kind=?,body=?,byline=?,title=?,answer=?,
            updated_at=CURRENT_TIMESTAMP WHERE identity=? AND
            (kind,body,byline,title,answer) != (?,?,?,?,?)""", (*values, key, *values))
        return existing["id"], "updated" if result.rowcount else "unchanged"
    result = db.execute("""INSERT INTO cards(identity,source,external_id,kind,body,byline,title,answer)
                         VALUES (?,?,?,?,?,?,?,?)""", (key, card.source, card.external_id, *values))
    return result.lastrowid, "created"


def create_app(directory=runtime.DB.parent, credentials=Path("/etc/reclaim"), lan=None, *, http=False):
    if http and not runtime.HTTP_ORIGIN:
        raise RuntimeError("HTTP dashboard is disabled")
    @contextmanager
    def database(write=False):
        db = sqlite3.connect(directory / runtime.DB.name, timeout=8)
        db.row_factory = sqlite3.Row
        try:
            with db:
                if write:
                    db.execute("BEGIN IMMEDIATE")
                yield db
        finally:
            db.close()

    @asynccontextmanager
    async def lifespan(api):
        if http:
            # The HTTPS service initializes SQLite. This listener needs no API keys.
            yield
            return
        for role in ("admin", "reader"):
            keys[role] = (credentials / (role + ".key")).read_bytes().strip()
        if min(map(len, keys.values())) < 40 or keys["reader"] == keys["admin"]:
            raise RuntimeError("Need two independent Reclaim keys")
        with database() as db:
            if db.execute("PRAGMA user_version").fetchone()[0] > 1:
                raise RuntimeError("Unsupported schema")
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(SCHEMA + daily.SCHEMA + weather.SCHEMA + preferences.SCHEMA + integrations.SCHEMA)
        yield

    api = FastAPI(title="Reclaim", version="@@VERSION@@", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)
    keys = {}
    bearer = HTTPBearer(auto_error=False)

    @api.middleware("http")
    async def protect(req: Request, call_next):
        if http and (req.url.path not in dashboard.PAGES or req.url.path=="/dashboard/password"
                     or "x-reclaim-ticket" in req.headers):
            return JSONResponse({"detail":"Not found"},404)
        if lan is not None:
            try:
                address = ipaddress.ip_address(req.client.host)
            except (AttributeError, ValueError):
                return JSONResponse({"detail": "Forbidden"}, 403)
            installer = req.url.path == "/Reclaim.user.js" and any(address in net for net in runtime.DISPLAY)
            if not installer and not any(address in net for net in lan):
                return JSONResponse({"detail": "Forbidden"}, 403)
        if runtime.LIVE:
            expected=network.origin(req,not http)
            if not expected or (req.url.path in dashboard.PAGES and req.headers.get("origin",expected)!=expected):
                return JSONResponse({"detail":"Unexpected server address or origin"},403)
            req.state.origin=expected
        if req.url.path in dashboard.PAGES:
            if req.method=="POST":
                size=req.headers.get("content-length","0")
                if not size.isdecimal() or len(size)>5 or int(size)>8192 or "transfer-encoding" in req.headers:
                    return JSONResponse({"detail":"Request too large"},413)
        elif req.url.path not in ("/health", "/Reclaim.user.js"):
            # Reject anonymous requests before parsing the body.
            header = req.headers.get("authorization", "").encode()
            valid = [secrets.compare_digest(header, b"Bearer " + key) for key in keys.values()]
            if not any(valid):
                return JSONResponse({"detail": "Unauthorized"}, 401, {"WWW-Authenticate": "Bearer"})
            if req.method in ("POST", "PATCH"):
                size = req.headers.get("content-length", "")
                if not size.isdecimal() or len(size) > 9 or int(size) > 8_388_608 or "transfer-encoding" in req.headers:
                    return JSONResponse({"detail": "Expected a bounded request up to 8 MiB"}, 413)
        res = await call_next(req)
        res.headers["Cache-Control"] = "no-store"
        return res

    def admin(token=Depends(bearer)):
        if not token or not secrets.compare_digest(token.credentials.encode(), keys["admin"]):
            raise HTTPException(403, "Administrator access required")

    private = [Depends(admin)]
    dashboard.register(api,database,private,directory,origin=runtime.HTTP_ORIGIN if http else runtime.ORIGIN)
    if http:
        return api

    @api.get("/Reclaim.user.js")
    def userscript(req:Request):
        script=Path(__file__).with_name("Reclaim.user.js").read_text()
        return Response(network.script(script,network.address(req)),media_type="application/javascript; charset=utf-8")

    @api.exception_handler(RequestValidationError)
    async def invalid(req, exc):
        return JSONResponse({"detail": [{"field": e["loc"], "message": e["msg"]}
                                        for e in exc.errors()[:5]]}, 422)

    @api.get("/health")
    def health():
        with database() as db:
            db.execute("SELECT id FROM cards LIMIT 1").fetchone()
        return {"ok": True}

    @api.get("/v1/schema", dependencies=private, include_in_schema=False)
    def schema():
        return api.openapi()

    @api.get("/v1/stats", dependencies=private)
    def stats():
        with database() as db:
            row = db.execute("""SELECT count(*) total,coalesce(sum(active),0) active,
                coalesce(sum(favorite),0) favorites,coalesce(sum(times_served),0) served FROM cards""")
            return dict(row.fetchone())

    def one(db, card_id):
        return serialize(db.execute(f"SELECT {ADMIN_FIELDS} FROM cards WHERE id=?", (card_id,)).fetchone())

    @api.get("/v1/cards", dependencies=private)
    def listing(after: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=500), kind: Kind | None = None):
        with database() as db:
            rows = db.execute(f"""SELECT {ADMIN_FIELDS} FROM cards WHERE id>?
                AND (? IS NULL OR kind=?) ORDER BY id LIMIT ?""", (after,kind,kind,limit))
            return {"cards": [serialize(row) for row in rows]}

    @api.get("/v1/cards/{card_id}", dependencies=private)
    def get_card(card_id: int):
        with database() as db:
            return one(db, card_id)

    @api.post("/v1/cards", dependencies=private)
    def add(card: Card):
        with database(True) as db:
            cid, result = store(db, card)
            return {"result": result, "card": one(db, cid)}

    @api.post("/v1/import", dependencies=private)
    def bulk(batch: Batch):
        totals = dict(created=0, updated=0, unchanged=0)
        with database(True) as db:
            for card in batch.cards:
                totals[store(db,card)[1]] += 1
        return totals

    @api.patch("/v1/cards/{card_id}", dependencies=private)
    def edit(card_id: int, patch: Update):
        updates = patch.model_dump(exclude_none=True)
        if not updates:
            raise HTTPException(422, "Specify an edit")
        with database(True) as db:
            old = one(db,card_id)
            old.update(updates)
            if bool(old["answer"]) != (old["kind"] == "flashcard"):
                raise HTTPException(422, "Only flashcards require an answer")
            card = Card(**{k:old[k] for k in Card.model_fields})
            try:
                db.execute("""UPDATE cards SET identity=?,body=?,byline=?,title=?,answer=?,favorite=?,
                    active=?,updated_at=CURRENT_TIMESTAMP WHERE id=?""",
                    (identity(card),card.body,card.by,card.title,card.answer,old["favorite"],old["active"],card_id))
            except sqlite3.IntegrityError:
                raise HTTPException(409,"Duplicate card")
            return one(db,card_id)

    @api.delete("/v1/cards/{card_id}", dependencies=private)
    def remove(card_id: int):
        with database(True) as db:
            if not db.execute("DELETE FROM cards WHERE id=?", (card_id,)).rowcount:
                raise HTTPException(404, "Card not found")
            return {"deleted": card_id}

    @api.get("/v1/weather", dependencies=[Depends(bearer)])
    def local_weather():
        """Read cached public weather without contacting upstream providers."""
        with database() as db:
            data = weather.snapshot(db)
        if not data.get("current"):
            raise HTTPException(503, "Forecast has not arrived yet")
        return data

    @api.get("/v1/daily", dependencies=[Depends(bearer)])
    def daily_cards(kind: DailyKind | None = None):
        """Preview the local day's learning cards without changing delivery history."""
        with database() as db:
            day = daily.today(db)
            return {"day": day.isoformat(), "cards": daily.read(db, day, kind)}

    @api.post("/v1/draw", dependencies=[Depends(bearer)])
    def draw(options: Draw):
        """Return active cards and record service, not proof of reading."""
        with database(True) as db:
            if options.kind in daily.KINDS:
                if options.favorites_only:
                    raise HTTPException(422, "Daily cards do not support favorites")
                return {"cards": daily.read(db, daily.today(db), options.kind, options.count,
                                            options.cooldown_hours, draw=True)}
            rows=db.execute(f"""SELECT {FIELDS} FROM cards WHERE active=1
                AND (? IS NULL OR kind=?) AND favorite>=?
                AND (last_served IS NULL OR last_served<=datetime('now',?))
                ORDER BY last_served ASC,times_served ASC,random() LIMIT ?""",
                (options.kind,options.kind,options.favorites_only,f"-{options.cooldown_hours} hours",options.count))
            cards=[serialize(r) for r in rows]
            db.executemany("""UPDATE cards SET last_served=CURRENT_TIMESTAMP,
                times_served=times_served+1 WHERE id=?""", [(c["id"],) for c in cards])
        return {"cards": cards}
    return api


app = create_app(lan=runtime.ADMIN)

def http_dashboard():
    return create_app(lan=runtime.ADMIN,http=True)
