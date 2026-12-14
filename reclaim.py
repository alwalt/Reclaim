#!/usr/bin/env python3
"""Reclaim LAN client. Uses the private YAML configuration."""
import configure
import argparse
import csv
import http.client
import json
from pathlib import Path
import ssl
import sys

CONFIG = Path.home()/".config/reclaim"


class APIError(Exception):
    def __init__(self, status, detail):
        self.status = status
        super().__init__(f"HTTP {status}: {detail}")


def request(path, payload=None, method=None, role="admin"):
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.load_verify_locations(cafile=str(CONFIG/"server.crt"))
    server=configure.load()["server"]
    conn = http.client.HTTPSConnection(server["address"], server["port"], context=ctx, timeout=15)
    headers = {"Content-Type":"application/json"}
    if role:
        if role not in ("admin","reader"):
            raise ValueError("Unknown API role")
        headers["Authorization"] = "Bearer "+(CONFIG/(role+".key")).read_text().strip()
    data = json.dumps(payload,ensure_ascii=False).encode() if payload is not None else None
    try:
        conn.request(method or ("POST" if data else "GET"),path,data,headers)
        res=conn.getresponse()
        result=json.loads(res.read())
        if res.status>=400:
            raise APIError(res.status,result.get("detail","Request failed"))
        return result
    finally:
        conn.close()


def read_cards(path):
    with path.open(encoding="utf-8-sig",newline="") as f:
        if path.suffix.lower()==".csv":
            rows=csv.DictReader(f)
            for row in rows:
                fields={k.strip().lower():(v or "").strip() for k,v in row.items() if k}
                def first(*names):
                    return next((fields[k] for k in names if fields.get(k)), "")
                body=first("highlight","highlight text","quote","text")
                if not body:
                    raise ValueError(f"No highlight text at CSV line {rows.line_num}")
                yield dict(kind="highlight",source="readwise",body=body,
                           by=first("book author","author"),title=first("book title","title"),
                           external_id=first("highlight id","highlight_id","readwise highlight id"))
        else:
            for line in f:
                if line.strip():
                    body,_,credit=line.strip().partition(" | ")
                    yield dict(body=body,by=credit)


def submit(args):
    cmd=args.command
    if cmd=="health":
        return request("/health",role=None)
    if cmd in ("stats","schema"):
        return request("/v1/"+cmd)
    if cmd=="list":
        return request(f"/v1/cards?after={args.after}&limit={args.limit}")
    if cmd=="daily":
        return request("/v1/daily"+("?kind="+args.kind if args.kind else ""),role="reader")
    if cmd=="draw":
        return request("/v1/draw",dict(count=args.count,cooldown_hours=args.cooldown_hours,kind=args.kind),role="reader")
    if cmd=="add":
        return request("/v1/cards",dict(body=args.text,by=args.by,kind=args.kind,answer=args.answer))
    if cmd=="import":
        items=list(read_cards(args.file))
        if args.preview:
            return {"count":len(items),"first":items[:1]}
        results=dict(created=0,updated=0,unchanged=0)
        for i in range(0,len(items),200):
            r=request("/v1/import",dict(cards=items[i:i+200]))
            for k in results:
                results[k]+=r[k]
        return results
    if cmd=="edit":
        patch={k:v for k,v in vars(args).items() if k not in ("command","id") and v is not None}
        for flag in ("active","favorite"):
            if flag in patch:
                patch[flag]=patch[flag]=="yes"
        return request(f"/v1/cards/{args.id}",patch,"PATCH")
    if cmd=="delete":
        return request(f"/v1/cards/{args.id}",method="DELETE")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="command",required=True)
    for name in ("health","stats","schema"):
        sub.add_parser(name)
    p=sub.add_parser("list")
    p.add_argument("--after",type=int,default=0)
    p.add_argument("--limit",type=int,default=50)
    p=sub.add_parser("add")
    p.add_argument("text")
    p.add_argument("--by",default="")
    p.add_argument("--kind",choices=["quote","reminder","fact","flashcard","highlight"],default="quote")
    p.add_argument("--answer",default="")
    sub.add_parser("dashboard",help="Show a one-time administrator recovery link")
    p=sub.add_parser("weather", help="Configured local weather")
    p.add_argument("--preview", action="store_true", help="Save a standalone Weather.html snapshot")
    sources=["word","history","wikipedia"]
    p=sub.add_parser("daily",help="Preview today’s learning cards without recording a draw")
    p.add_argument("kind",nargs="?",choices=sources)
    p=sub.add_parser("draw")
    p.add_argument("--kind",choices=sources+["quote","highlight","reminder","fact","flashcard"])
    p.add_argument("--count",type=int,default=1)
    p.add_argument("--cooldown-hours",type=int,default=0)
    p=sub.add_parser("import")
    p.add_argument("file",type=Path)
    p.add_argument("--preview",action="store_true")
    p=sub.add_parser("edit")
    p.add_argument("id",type=int)
    for field in ("body","by","title","answer"):
        p.add_argument("--"+field)
    for field in ("favorite","active"):
        p.add_argument("--"+field,choices=["yes","no"])
    p=sub.add_parser("delete")
    p.add_argument("id",type=int)
    p.add_argument("--confirm",action="store_true",required=True)
    try:
        args=parser.parse_args()
        if args.command=="dashboard":
            if not sys.stdout.isatty():
                sys.exit("Run this command in a private terminal to view the recovery link.")
            ticket=request("/v1/dashboard-ticket",{})["ticket"]
            print("Private administrator link. Open once within 90 seconds. Do not share it.")
            print(configure.origins(configure.load())[0]+"/#"+ticket)
            sys.exit(0)
        if args.command=="weather":
            from tools import weather_client
            weather_client.run(args, request)
            sys.exit(0)
        data=submit(args)
        if args.command=="daily":
            print("Reclaim • "+data["day"]+" • Pacific time")
            for card in data["cards"]:
                print("\n"+card["kind"].upper()+"   "+card["title"])
                print(card["body"])
                print(card["by"]+"   "+card["url"])
            if not data["cards"]:
                print("No cards have arrived for this selection today.")
            else:
                print("\nExcerpts may be shortened. "+data["cards"][0]["license_url"])
        else:
            print(json.dumps(data,ensure_ascii=False,indent=2))
    except (APIError,ValueError,OSError,http.client.HTTPException) as e:
        sys.exit(str(e))
