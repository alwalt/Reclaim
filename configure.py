"""Validate a private YAML file and render a deployable Reclaim bundle."""
import argparse
import subprocess
import ipaddress
import json
import hashlib
import re
import os
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import yaml

ROOT = Path(__file__).resolve().parent
EXAMPLE = ROOT / "config.example.yaml"
DEFAULT = Path.home()/".config/reclaim/config.yaml"


class UniqueLoader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):
        result = super().construct_mapping(node, deep)
        if len(result) != len(node.value):
            raise ValueError("Duplicate configuration keys")
        return result


def validate(c):
    shape = {"server":"address hostname port display_port","network":"allowed_subnets admin_subnets",
             "location":"city latitude longitude timezone","weather":"enabled temperature_unit wind_unit",
             "sources":"readwise history wikipedia vocabulary","database":"path"}
    if not isinstance(c,dict) or set(c)!=set(shape):
        raise ValueError("Expected the sections in config.example.yaml")
    for section,keys in shape.items():
        optional={"require_setup_code","http_port"} if section=="server" else set()
        if not isinstance(c[section],dict) or set(c[section])-optional!=set(keys.split()):
            raise ValueError("Missing or unknown fields in "+section)
    s=c["server"]
    if type(s["address"])!=str:
        raise ValueError("Expected an IPv4 address")
    address=ipaddress.IPv4Address(s["address"])
    trusted=[ipaddress.ip_network(x) for x in ("127.0.0.0/8","10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")]
    if not any(address in block for block in trusted):
        raise ValueError("Use a private or loopback IPv4 address")
    host=s["hostname"]
    if not isinstance(host,str) or len(host)>253 or not all(re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?",x) for x in host.split(".")):
        raise ValueError("Invalid certificate hostname")
    ports=[s["port"],s["display_port"]]
    if type(s.get("require_setup_code",True))!=bool:
        raise ValueError("require_setup_code must be true or false")
    if s.get("http_port") is not None:
        ports.append(s["http_port"])
    if not all(type(p)==int and 1024<=p<=65535 for p in ports) or len(ports)!=len(set(ports)):
        raise ValueError("Choose distinct unprivileged ports")
    for ranges in c["network"].values():
        if not isinstance(ranges,list) or not ranges:
            raise ValueError("Provide at least one trusted IPv4 network per list")
        for value in ranges:
            if type(value)!=str or "/" not in value or not any(ipaddress.IPv4Network(value).subnet_of(block) for block in trusted):
                raise ValueError("Use private or loopback IPv4 CIDR ranges")
    loc=c["location"]
    if not isinstance(loc["city"],str) or not 1<=len(loc["city"].strip())<=100 or not loc["city"].isprintable():
        raise ValueError("Invalid city")
    for field,limit in (("latitude",90),("longitude",180)):
        v=loc[field]
        if type(v) not in (int,float) or not -limit<=v<=limit:
            raise ValueError("Invalid "+field)
    zone=loc["timezone"]
    if not isinstance(zone,str) or not re.fullmatch(r"[A-Za-z0-9_+/-]+",zone):
        raise ValueError("Invalid time zone")
    ZoneInfo(zone)
    w=c["weather"]
    if w["temperature_unit"] not in ("celsius","fahrenheit") or w["wind_unit"] not in ("mph","kmh","ms","kn"):
        raise ValueError("Unsupported weather units")
    if not all(type(v)==bool for v in [*c["sources"].values(),w["enabled"]]):
        raise ValueError("Use true or false for source switches")
    path=c["database"]["path"]
    if not isinstance(path,str) or not re.fullmatch(r"/var/lib/reclaim(?:-[a-z0-9_-]+)?/[a-zA-Z0-9_-]+\.sqlite3",path):
        raise ValueError("Use /var/lib/reclaim[-instance]/name.sqlite3")
    return c


def load(path=None):
    path=Path(path or os.environ.get("RECLAIM_CONFIG") or DEFAULT).expanduser()
    if path.stat().st_size>65536:
        raise ValueError("Configuration too large")
    return validate(yaml.load(path.read_text(),Loader=UniqueLoader))


def origins(c):
    s=c["server"]
    return ("https://{}:{}".format(s["address"],s["port"]),
            "http://{}:{}".format(s["address"],s["display_port"]))


# ReclaimList accepts a small subset of cosmetic selectors. No scriptlets or actions.
_DOMAIN = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}")
_ATOM = r'(?:[.#][a-zA-Z_][\w-]*|\[(?:(?:id|class)[\^$]?="[a-zA-Z0-9_.-]+"|data-[a-z0-9_-]+(?:[\^$]?="[a-zA-Z0-9_.-]+")?)\])'
_SELECTOR = re.compile(r"(?:div|section|aside|ins)?" + _ATOM + r"{1,4}", re.ASCII)


def placement_rules(directory):
    """Read each list once at build time, retaining source locations for diagnostics."""
    result = {"generic": [], "sites": {}, "exceptions": {}}
    for filename, group in (("generic", "generic"), ("websites", "sites"), ("exceptions", "exceptions")):
        path = directory / (filename + ".txt")
        for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            line = raw.strip()
            if not line or line.startswith("!"):
                continue
            def invalid(reason):
                raise ValueError(f"{path.name}:{number} {reason}")
            domain, sep, selector = line.partition("#@#" if group == "exceptions" else "##")
            if not sep or len(line) > 512:
                invalid("Missing separator or oversized rule")
            if group == "generic":
                if domain:
                    invalid("Generic rules must start with ##")
                rules = result[group]
            else:
                if len(domain) > 253 or not _DOMAIN.fullmatch(domain):
                    invalid("Expected one lowercase domain")
                rules = result[group].setdefault(domain, [])
            if ":has(" in selector:
                parent, _, child = selector.partition(":has(> ")
                if group == "generic" or parent not in result["generic"] or not re.fullmatch(
                        r'div\[id\^="[a-zA-Z0-9_-]+"\]\)', child):
                    invalid("Expected a generic parent and a scoped direct child ID prefix")
            elif group != "generic" and re.fullmatch(r'div\[id\^="[a-zA-Z0-9_-]+"\] \+ div', selector):
                pass  # A plain label immediately following an empty ad mount.
            elif domain == "www.reddit.com" and selector == "shreddit-ad-post":
                pass  # Dedicated feed component, verified separately in the browser.
            elif not _SELECTOR.fullmatch(selector):
                invalid("Unsupported placement selector")
            if selector in rules:
                invalid("Duplicate placement rule")
            rules.append(selector)
    return result


def release_version():
    value = (ROOT / "VERSION").read_text(encoding="ascii").strip()
    if not re.fullmatch(r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}", value):
        raise ValueError("VERSION must contain a numeric major.minor.patch release")
    return value


def userscript(c, *, version=None):
    admin,display=origins(c)
    text=(ROOT/"browser"/"Reclaim.user.js.template").read_text()
    vals={"VERSION":version or release_version(),"RULE_DOMAIN":json.dumps(_DOMAIN.pattern),"RULE_SELECTOR":json.dumps(_SELECTOR.pattern),
          "PLACEMENT_RULES":json.dumps(placement_rules(ROOT/"rules"),separators=(",",":")),
          "CACHE_ID":hashlib.sha256(json.dumps(c,sort_keys=True).encode()).hexdigest()[:16],
          "ADMIN":admin,"DISPLAY":display,"HOST":c["server"]["address"]}
    if c["server"].get("http_port"):
        vals["HTTP_GUARD"]="||location.origin==='http://{}:{}'".format(vals["HOST"],c["server"]["http_port"])
    else:
        vals["HTTP_GUARD"]=""
    return re.sub(r"@@([A-Z_]+)@@",lambda m:vals[m[1]],text)


def build(c,out):
    out=Path(out).resolve()
    if out in (ROOT, ROOT/"server") or (out.exists() and any(out.iterdir()) and not (out/"deployment.json").is_file()):
        raise ValueError("Choose an empty directory or an existing Reclaim build")
    out.mkdir(parents=True,exist_ok=True,mode=0o700)
    src=ROOT/"server"
    s=c["server"]
    release=release_version()
    vals={"VERSION":release,"RELEASE":"v"+release,"HTTP_PORT":str(s.get("http_port") or 0),
          "SETUP_CODE":str(int(s.get("require_setup_code",True))),
          "ADDRESS":s["address"],"HOSTNAME":s["hostname"],"API_PORT":str(s["port"]),
          "DISPLAY_PORT":str(s["display_port"]),"DB":c["database"]["path"],
          "DATA_DIR":str(Path(c["database"]["path"]).parent)}
    for f in [*src.iterdir(), *(src/"systemd").iterdir()]:
        if not f.is_file() or f.name.startswith("test_") or f.suffix not in {".py",".service",".timer",".path",".html",".sh"}:
            continue
        data=re.sub(r"@@([A-Z_]+)@@",lambda m:vals[m[1]],f.read_text())
        (out/f.name).write_text(data)
    (out/"Reclaim.user.js").write_text(userscript(c,version=release))
    (out/"deployment.json").write_text(json.dumps(c,indent=2)+"\n")
    (out/"install.sh").chmod(0o700)


def automatic():
    """Use only an unambiguous private LAN on a fresh installation."""
    def ip(*args):
        return json.loads(subprocess.check_output(["ip","-j","-4",*args],text=True))
    routes=ip("route","show","default")
    error="Expected one private LAN address on one default route. Use --config with explicit networks."
    if len(routes)!=1 or not routes[0].get("dev"):
        raise ValueError(error)
    addresses=[a for link in ip("addr","show","dev",routes[0]["dev"])
               for a in link["addr_info"] if a.get("scope")=="global"]
    if len(addresses)!=1:
        raise ValueError(error)
    a=addresses[0]
    interface=ipaddress.IPv4Interface((a["local"],a["prefixlen"]))
    if interface.ip.is_loopback or not 24<=interface.network.prefixlen<=30:
        raise ValueError(error)
    c=load(EXAMPLE)
    c["server"].update(address=str(interface.ip),hostname="reclaim.local")
    for key in c["network"]:
        c["network"][key]=[str(interface.network)]
    c["location"]["timezone"]="UTC"
    c["weather"]["enabled"]=False
    validate(c)
    print("Trusted admin and display network",interface.network)
    return c


def wizard(path):
    """Collect the settings needed before the dashboard can start."""
    if path.exists():
        raise ValueError(f"{path} already exists. Use --config with a new path or build the existing file.")
    c=load(EXAMPLE)
    def ask(label,default):
        return input(f"{label} [{default}] ").strip() or str(default)
    print("Reclaim · Server setup")
    print("Use the Linux server's LAN address. Loopback only works on that machine.")
    s=c["server"]
    s["address"]=ask("Server IPv4 address",s["address"])
    ip=ipaddress.IPv4Address(s["address"])
    if not ip.is_loopback:
        s["hostname"]="reclaim.local"
    print("For DHCP, use a stable local DNS name that resolves to this server.")
    s["hostname"]=ask("Certificate hostname",s["hostname"])
    s["port"]=int(ask("HTTPS dashboard port",s["port"]))
    s["display_port"]=int(ask("HTTP card feed port",s["display_port"]))
    print("Enter trusted IPv4 CIDRs separated by commas. Anyone on a display network can read shared cards.")
    default="127.0.0.0/8" if ip.is_loopback else str(ipaddress.ip_network(f"{ip}/24",strict=False))
    admin=ask("Admin networks",default)
    display=ask("Display networks",admin)
    for key,value in (("admin_subnets",admin),("allowed_subnets",display)):
        c["network"][key]=[part.strip() for part in value.split(",")]
    print("Without a code, the first person on an admin network can claim this server.")
    def yes(prompt,default):
        while True:
            value=ask(prompt,default).lower()
            if value in ("yes","y","no","n"):
                return value.startswith("y")
            print("Please enter yes or no.")
    s["require_setup_code"]=yes("Require a one-time setup code?", "n")
    print("Optional HTTP sends passwords and Readwise tokens in cleartext. Keep HTTPS for private networks too.")
    if yes("Also allow an HTTP dashboard on the admin networks?", "n"):
        s["http_port"]=int(ask("HTTP dashboard port",8081))
    c["location"]["timezone"]="UTC"
    # Wait for an explicit location before requesting a forecast.
    c["weather"]["enabled"]=False
    validate(c)
    print("Dashboard",origins(c)[0])
    if input("Save this configuration and build the installer? [y/N] ").strip().lower() not in ("y","yes"):
        raise SystemExit("Cancelled without saving.")
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"w") as out:
        yaml.safe_dump(c,out,sort_keys=False)
    print("Saved",path)
    return c


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config",type=Path)
    parser.add_argument("--output",type=Path,default=ROOT/"dist")
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument("--check",action="store_true")
    mode.add_argument("--auto",action="store_true",help="Detect a private LAN on the Linux server")
    mode.add_argument("--wizard",action="store_true",help="Create a new private configuration interactively")
    args=parser.parse_args()
    try:
        path=Path(args.config or os.environ.get("RECLAIM_CONFIG") or DEFAULT).expanduser()
        config=automatic() if args.auto else wizard(path) if args.wizard else load(path)
        if not args.check:
            build(config,args.output)
        print("Configuration valid" if args.check else "Generated "+str(args.output))
    except (ValueError,KeyError,OSError,subprocess.CalledProcessError,yaml.YAMLError,ZoneInfoNotFoundError) as exc:
        parser.error(str(exc))
