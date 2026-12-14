"""Issue a short-lived setup code from the server console for an unclaimed library."""
import hashlib
import secrets
import sqlite3
import sys
import time

import integrations
import runtime


def configured(db):
    return bool(db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dashboard_auth'").fetchone()
                and db.execute("SELECT 1 FROM dashboard_auth WHERE id=1").fetchone())


def issue(db):
    with db:
        db.execute("BEGIN IMMEDIATE")
        if configured(db) or not runtime.REQUIRE_SETUP_CODE:
            return None
        code=secrets.token_urlsafe(18)
        integrations.write(db,"setup_code",dict(digest=hashlib.sha256(code.encode()).hexdigest(),
                                                 expires=int(time.time())+1800))
        return code


def valid(db, code):
    if not runtime.REQUIRE_SETUP_CODE:
        return not configured(db)
    record=integrations.read(db,"setup_code")
    return bool(not configured(db) and record and time.time()<record["expires"]
                and isinstance(code,str) and code.isascii()
                and secrets.compare_digest(record["digest"],hashlib.sha256(code.encode()).hexdigest()))


if __name__=="__main__":
    if not runtime.REQUIRE_SETUP_CODE:
        print("Setup codes are disabled. Open the dashboard at",runtime.ORIGIN)
        sys.exit(0)
    if not sys.stdout.isatty():
        sys.exit("Run from an interactive server terminal to show the setup code.")
    with sqlite3.connect(runtime.DB.as_uri()+"?mode=rw",uri=True,timeout=10) as db:
        code=issue(db)
    print("Dashboard",runtime.ORIGIN)
    if code:
        print("One-time setup code (valid for 30 minutes)",code)
    else:
        print("Admin already configured. Sign in with your existing password.")
