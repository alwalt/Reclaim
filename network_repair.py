"""Prepare an existing installation for a LAN address change without widening access."""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
import configure

KEYS = Path("/etc/reclaim")
NETWORK = Path("/var/lib/reclaim-network")
DOCKER = os.environ.get("RECLAIM_INSTALL_METHOD") == "docker"


def local_ips():
    links = json.loads(subprocess.check_output(["ip","-j","-4","addr","show"], text=True))
    return {a["local"] for link in links for a in link["addr_info"] if a["scope"] == "global"}


def follow_lan(config):
    old = config["server"]["address"]
    if ipaddress.ip_address(old).is_loopback:
        return config
    ips = local_ips()
    if old in ips:
        return config
    # Only follow a move within a previously configured administrator network.
    ranges = [ipaddress.ip_network(n) for n in config["network"]["admin_subnets"]]
    candidates = [ip for ip in ips if any(ipaddress.ip_address(ip) in n and
                  ipaddress.ip_address(old) in n for n in ranges)]
    if len(candidates) != 1:
        raise ValueError("No unique replacement IP in the original admin network. Review --config and bind settings.")
    print(f"Reclaim LAN address changed from {old} to {candidates[0]}. Check HTTPS under Network.")
    config["server"]["address"] = candidates[0]
    return configure.validate(config)


def choose_name(config, name):
    if name == "ip":
        return
    server = config["server"]
    server["hostname"] = name
    configure.validate(config)
    if not any(c.isalpha() for c in name) or {a[4][0] for a in socket.getaddrinfo(
            name, None, socket.AF_INET)} != {server["address"]}:
        raise ValueError("Configure local DNS to point only to this Reclaim server first.")


def renew(server, keys):
    backup = Path(tempfile.mkdtemp(prefix="prior-tls-", dir=keys))
    cert, key = keys/"server.crt", keys/"server.key"
    for path in (cert, key):
        shutil.copy2(path, backup/path.name)
    print("Previous certificate and key backed up in", backup)
    with tempfile.TemporaryDirectory(dir=keys) as folder:
        tmp = Path(folder)
        name, ip = server["hostname"], server["address"]
        subprocess.run(["openssl","req","-x509","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1",
                        "-nodes","-days","365","-subj","/CN="+name,"-addext",f"subjectAltName=IP:{ip},DNS:{name}",
                        "-addext","basicConstraints=critical,CA:FALSE","-addext","extendedKeyUsage=serverAuth",
                        "-keyout",tmp/key.name,"-out",tmp/cert.name],check=True)
        import ssl
        ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(tmp/cert.name,tmp/key.name)
        for path in (cert,key):
            target=tmp/path.name
            if os.geteuid()==0:
                os.chown(target,0,path.stat().st_gid)
            target.chmod(0o640 if os.geteuid()==0 else 0o600)
        (tmp/key.name).replace(key)
        try:
            (tmp/cert.name).replace(cert)
        except OSError:
            shutil.copy2(backup/key.name,key)
            raise
    subprocess.run(["openssl","x509","-in",cert,"-noout","-fingerprint","-sha256"],check=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name",nargs="?",help="Local DNS hostname or ip for direct addressing")
    parser.add_argument("--renew-certificate",action="store_true")
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    if args.renew_certificate and not args.name:
        parser.error("Choose a DNS name or ip before renewing.")
    path=NETWORK/"docker.json" if DOCKER else Path("/opt/reclaim/deployment.json")
    config=follow_lan(configure.load(path))
    if args.name:
        choose_name(config,args.name)
    if DOCKER:
        tmp=path.with_suffix(".new")
        tmp.write_text(json.dumps(config))
        tmp.chmod(0o644)
    else:
        if not args.output:
            parser.error("Run through install.sh")
        configure.build(config,args.output)
    if args.renew_certificate:
        renew(config["server"],KEYS)
    if DOCKER:
        tmp.replace(path)
    if DOCKER and args.name:
        from server.listener_repair import retarget
        retarget(NETWORK/"settings.json", args.name,config["server"],config["network"])


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
import configure

KEYS = Path("/etc/reclaim")
NETWORK = Path("/var/lib/reclaim-network")
DOCKER = os.environ.get("RECLAIM_INSTALL_METHOD") == "docker"


def local_ips():
    links = json.loads(subprocess.check_output(["ip","-j","-4","addr","show"], text=True))
    return {a["local"] for link in links for a in link["addr_info"] if a["scope"] == "global"}


def follow_lan(config):
    old = config["server"]["address"]
    if ipaddress.ip_address(old).is_loopback:
        return config
    ips = local_ips()
    if old in ips:
        return config
    # Only follow a move within a previously configured administrator network.
    ranges = [ipaddress.ip_network(n) for n in config["network"]["admin_subnets"]]
    candidates = [ip for ip in ips if any(ipaddress.ip_address(ip) in n and
                  ipaddress.ip_address(old) in n for n in ranges)]
    if len(candidates) != 1:
        raise ValueError("No unique replacement IP in the original admin network. Review --config and bind settings.")
    print(f"Reclaim LAN address changed from {old} to {candidates[0]}. Check HTTPS under Network.")
    config["server"]["address"] = candidates[0]
    return configure.validate(config)


def choose_name(config, name):
    if name == "ip":
        return
    server = config["server"]
    server["hostname"] = name
    configure.validate(config)
    if not any(c.isalpha() for c in name) or {a[4][0] for a in socket.getaddrinfo(
            name, None, socket.AF_INET)} != {server["address"]}:
        raise ValueError("Configure local DNS to point only to this Reclaim server first.")


def renew(server, keys):
    backup = Path(tempfile.mkdtemp(prefix="prior-tls-", dir=keys))
    cert, key = keys/"server.crt", keys/"server.key"
    for path in (cert, key):
        shutil.copy2(path, backup/path.name)
    print("Previous certificate and key backed up in", backup)
    with tempfile.TemporaryDirectory(dir=keys) as folder:
        tmp = Path(folder)
        name, ip = server["hostname"], server["address"]
        subprocess.run(["openssl","req","-x509","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1",
                        "-nodes","-days","365","-subj","/CN="+name,"-addext",f"subjectAltName=IP:{ip},DNS:{name}",
                        "-addext","basicConstraints=critical,CA:FALSE","-addext","extendedKeyUsage=serverAuth",
                        "-keyout",tmp/key.name,"-out",tmp/cert.name],check=True)
        import ssl
        ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(tmp/cert.name,tmp/key.name)
        for path in (cert,key):
            target=tmp/path.name
            if os.geteuid()==0:
                os.chown(target,0,path.stat().st_gid)
            target.chmod(0o640 if os.geteuid()==0 else 0o600)
        (tmp/key.name).replace(key)
        try:
            (tmp/cert.name).replace(cert)
        except OSError:
            shutil.copy2(backup/key.name,key)
            raise
    subprocess.run(["openssl","x509","-in",cert,"-noout","-fingerprint","-sha256"],check=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name",nargs="?",help="Local DNS hostname or ip for direct addressing")
    parser.add_argument("--renew-certificate",action="store_true")
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    if args.renew_certificate and not args.name:
        parser.error("Choose a DNS name or ip before renewing.")
    path=NETWORK/"docker.json" if DOCKER else Path("/opt/reclaim/deployment.json")
    config=follow_lan(configure.load(path))
    if args.name:
        choose_name(config,args.name)
    if DOCKER:
        tmp=path.with_suffix(".new")
        tmp.write_text(json.dumps(config))
        tmp.chmod(0o644)
    else:
        if not args.output:
            parser.error("Run through install.sh")
        configure.build(config,args.output)
    if args.renew_certificate:
        renew(config["server"],KEYS)
    if DOCKER:
        tmp.replace(path)
    if args.name:
        values = (args.name,config["server"],config["network"])
        if DOCKER:
            retarget(NETWORK/"settings.json", *values)
        else:
            # The checkout may be in /root, inaccessible to the service account.
            import inspect
            helper = "import json,os,sys,tempfile,ipaddress\nfrom pathlib import Path\n" + inspect.getsource(retarget)
            helper += '\nretarget(Path("/var/lib/reclaim-network/settings.json"), *json.load(sys.stdin))'
            subprocess.run(["runuser","-u","reclaim","--","python3","-I","-c",helper],
                           input=json.dumps(values),text=True,check=True)


if __name__=="__main__":
    try:
        os.umask(0o077)
        main()
    except (ValueError,OSError,subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
