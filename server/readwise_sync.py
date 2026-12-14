"""One-way Readwise export into the Reclaim library. No token or card logging."""
from datetime import datetime, timedelta, timezone
from http.client import HTTPSConnection
import json
import time
import preferences
import integrations
import sqlite3
import sys
from urllib.parse import urlencode
from app import Card, store

import runtime
DB = runtime.DB


class AuthorizationError(RuntimeError):
    """The provider rejected the supplied credentials."""


def get(token, endpoint):
    conn = HTTPSConnection("readwise.io", timeout=45)
    try:
        conn.request("GET", "/api/v2/" + endpoint, headers={"Authorization": "Token " + token})
        response = conn.getresponse()
        if response.status in (401,403):
            raise AuthorizationError("Readwise authorization failed")
        if endpoint=="auth/":
            if response.status!=204:
                raise RuntimeError("Readwise verification failed")
            return
        if response.status != 200:
            raise RuntimeError(f"Readwise HTTP {response.status}")
        return json.loads(response.read())
    finally:
        conn.close()


def sync(db, fetch):
    start = datetime.now(timezone.utc) - timedelta(minutes=5)
    db.execute("CREATE TABLE IF NOT EXISTS readwise_state (id INTEGER PRIMARY KEY CHECK(id=1), since TEXT NOT NULL)")
    row = db.execute("SELECT since FROM readwise_state WHERE id=1").fetchone()
    params = {"includeDeleted": "true"}
    if row:
        params["updatedAfter"] = row[0]
    seen = set()
    counts = dict(created=0, updated=0, unchanged=0, deactivated=0, skipped=0)
    while True:
        page = fetch("export/?" + urlencode(params))
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS readwise_books(
                highlight_id TEXT PRIMARY KEY, book_id TEXT NOT NULL)""")
            for book in page["results"]:
                bid = str(int(book["user_book_id"]))
                if book.get("is_deleted"):
                    counts["deactivated"] += db.execute("""UPDATE cards SET active=0
                        WHERE active=1 AND source='readwise' AND external_id IN
                        (SELECT highlight_id FROM readwise_books WHERE book_id=?)""",(bid,)).rowcount
                for h in book.get("highlights") or []:
                    hid = str(int(h["id"]))
                    db.execute("INSERT OR REPLACE INTO readwise_books VALUES (?,?)",(hid,bid))
                    if book.get("is_deleted") or h.get("is_deleted") or h.get("is_discard"):
                        counts["deactivated"] += db.execute("""UPDATE cards SET active=0
                            WHERE active=1 AND source='readwise' AND external_id=?""",(hid,)).rowcount
                        continue
                    text = (h.get("text") or "").strip()
                    if not text or len(text)>12000:
                        counts["skipped"] += 1
                        continue
                    card = Card(source="readwise",kind="highlight",external_id=hid,body=text,
                                title=(book.get("title") or "")[:512],by=(book.get("author") or "")[:512])
                    counts[store(db,card)[1]] += 1
            cursor = page["nextPageCursor"]
            if not cursor:
                db.execute("INSERT OR REPLACE INTO readwise_state VALUES (1,?)",(start.isoformat(),))
                return counts
        if cursor in seen:
            raise RuntimeError("Repeated export cursor")
        seen.add(cursor)
        params["pageCursor"] = cursor


def run(db,directory,scheduled=True):
    with integrations.exclusive(directory):
        target=integrations.key(directory)
        if not target.is_file():
            return
        if scheduled and integrations.read(db,"sync") not in ("queued","running"):
            config=preferences.load(db)[1]
            slot=preferences.readwise_slot(config,time.time())
            db.execute("CREATE TABLE IF NOT EXISTS readwise_state (id INTEGER PRIMARY KEY CHECK(id=1), since TEXT NOT NULL)")
            row=db.execute("SELECT since FROM readwise_state WHERE id=1").fetchone()
            if row and datetime.fromisoformat(row[0]).timestamp()+300>=slot:
                return
        with db:
            integrations.write(db,"sync_started",int(time.time()))
            integrations.write(db,"sync","running")
        try:
            token=target.read_text().strip()
            counts=sync(db,lambda path:get(token,path))
        except Exception as exc:
            with db:
                integrations.write(db,"sync_auth_error",isinstance(exc,AuthorizationError))
                integrations.write(db,"sync","failed")
            raise
        with db:
            integrations.write(db,"sync_result",dict(finished=int(time.time()),counts=counts))
            integrations.write(db,"sync","completed")
        (directory/"display.request").touch()
        return counts


if __name__ == "__main__":
    try:
        with sqlite3.connect(DB,timeout=15) as db:
            db.row_factory=sqlite3.Row
            result=run(db,DB.parent,"--scheduled" in sys.argv)
            if result:
                print(result)
    except Exception as e:
        sys.exit("Sync failed: "+type(e).__name__)
