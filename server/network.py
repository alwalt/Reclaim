"""Listener settings. Installation networks are the maximum allowed access."""
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
import json
import os
import re
import socket
import subprocess
from functools import lru_cache
import tempfile
from threading import Lock

import runtime

FILE=Path("/var/lib/reclaim-network/settings.json")
LOCK=Lock()
BASE=runtime.SERVER
DEFAULTS=dict(bind=BASE["address"] if IPv4Address(BASE["address"]).is_loopback else "*",
              hostname="",port=BASE["port"],display_port=BASE["display_port"],**runtime.CONFIG["network"])
current=DEFAULTS.copy()


def validate(data):
    if not isinstance(data,dict) or set(data)!=set(DEFAULTS):
        raise ValueError("Expected all network settings")
    ports=[data["port"],data["display_port"]]
    if any(type(p)!=int or not 1024<=p<=65535 for p in ports) or len(set(ports))!=2 or BASE.get("http_port") in ports:
        raise ValueError("Choose distinct ports from 1024 to 65535")
    name=data["hostname"]
    if type(name)!=str or (name and (len(name)>253 or not re.fullmatch(r"[a-z0-9.-]*[a-z][a-z0-9.-]*",name)
            or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?",x) for x in name.split(".")))):
        raise ValueError("Enter a DNS hostname without a port or protocol")
    bind=data["bind"]
    if type(bind)!=str or (bind!="*" and not any(IPv4Address(bind) in IPv4Network(block)
                                                for block in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16","127.0.0.0/8"))):
        raise ValueError("Bind to * or a private IPv4 address")
    for key in ("admin_subnets","allowed_subnets"):
        networks=data[key]
        if not isinstance(networks,list) or not 1<=len(networks)<=32:
            raise ValueError("Enter at least one network for each service")
        for block in networks:
            if type(block)!=str or "/" not in block or not any(IPv4Network(block).subnet_of(IPv4Network(limit)) for limit in DEFAULTS[key]):
                raise ValueError("Networks must stay within the installed ranges")
    return data


def read():
    try:
        return validate(json.loads(FILE.read_text()))
    except FileNotFoundError:
        return DEFAULTS.copy()


def address(req):
    return req.scope.get("server",(None,))[0] if runtime.LIVE else BASE["address"]


def advertised(ip):
    return current["hostname"] or ip


def script(text,ip):
    host=advertised(ip)
    for scheme,key in [("https","port"),("http","display_port"),("http","http_port")]:
        if BASE.get(key):
            text=text.replace(f"{scheme}://{BASE['address']}:{BASE[key]}",f"{scheme}://{host}:{current.get(key,BASE[key])}")
    return text.replace("// @connect      "+BASE["address"],"// @connect      "+host)


def origin(req,https=True):
    ip=address(req)
    port=current["port"] if https else BASE["http_port"]
    scheme="https" if https else "http"
    host=req.headers.get("host","").lower()
    # No arbitrary Host values in session checks or generated script metadata.
    if host and host in {f"{h}:{port}" for h in (ip,current["hostname"],BASE["hostname"]) if h}:
        return f"{scheme}://{host}"
    return None


@lru_cache(maxsize=1)
def certificate_names():
    # Read the actual certificate once per listener process, including after renewal.
    try:
        output=subprocess.check_output(["openssl","x509","-in","/etc/reclaim/server.crt",
            "-noout","-ext","subjectAltName"],stderr=subprocess.DEVNULL,text=True,timeout=3)
        return re.findall(r"(?:DNS:|IP Address:)([^,\s]+)",output)
    except (OSError,subprocess.SubprocessError):
        return []


def info(req):
    return dict(settings=current,address=address(req),certificate_names=certificate_names(),
                docker=os.environ.get("RECLAIM_INSTALL_METHOD")=="docker",certificate_host=BASE["hostname"],
                certificate_ip=BASE["address"],http_port=BASE.get("http_port"),
                limits=runtime.CONFIG["network"])


def save(data,ip,client):
    validate(data)
    if data["bind"] not in ("*",ip):
        raise ValueError("Use * or the local IP currently serving this dashboard")
    if not any(IPv4Address(client) in IPv4Network(n) for n in data["admin_subnets"]):
        raise ValueError("Keep this administrator device in the allowed networks")
    if data["hostname"] and data["hostname"]!=current["hostname"]:
        try:
            addresses={a[4][0] for a in socket.getaddrinfo(data["hostname"],None,socket.AF_INET)}
        except OSError:
            addresses=set()
        if ip not in addresses:
            raise ValueError("Configure local DNS for this server before using that hostname")
    with LOCK:
        if read()!=current:
            raise ValueError("Network changes are pending. Reopen the dashboard.")
        if data==current:
            return False
        for key in ("port","display_port"):
            if data[key]==current[key]:
                continue
            try:
                with socket.socket() as probe:
                    probe.bind(("0.0.0.0" if data["bind"]=="*" else ip,data[key]))
            except OSError:
                raise ValueError("Port %s is unavailable" % data[key]) from None
        fd,path=tempfile.mkstemp(dir=FILE.parent)
        try:
            with os.fdopen(fd,"w") as out:
                json.dump(data,out)
                out.flush()
                os.fsync(out.fileno())
                os.fchmod(out.fileno(),0o644)
            os.replace(path,FILE)
        finally:
            Path(path).unlink(missing_ok=True)
    return True
