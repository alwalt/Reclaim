"""Run Reclaim's existing Debian application and scheduled jobs without systemd."""
import ipaddress
import json
import os
from pathlib import Path
import signal
import secrets
import socket
import subprocess
import sys
import time

import configure
import network_repair

BUNDLE = Path("/tmp/reclaim")
CONFIG = Path("/var/lib/reclaim-network/docker.json")
KEYS = Path("/etc/reclaim")
INTERVALS = {"display": 300, "weather": 900, "daily": 3600, "readwise": 3600}


def configuration():
    if CONFIG.exists():
        config = configure.load(CONFIG)
        original = config["server"]["address"]
        network_repair.follow_lan(config)
        if config["server"]["address"] != original:
            tmp = CONFIG.with_suffix(".tmp")
            tmp.write_text(json.dumps(config))
            tmp.chmod(0o644)
            tmp.replace(CONFIG)
        return config
    lan = os.environ.get("RECLAIM_LAN", "auto")
    if lan == "auto":
        config = configure.automatic()
    else:
        if "/" not in lan:
            raise ValueError("Set RECLAIM_LAN to the host IPv4 address with prefix length")
        interface = ipaddress.IPv4Interface(lan)
        if not interface.ip.is_loopback and interface.ip in (interface.network.network_address,
                                                              interface.network.broadcast_address):
            raise ValueError("Use the host's LAN address, not the network or broadcast address")
        config = configure.load(configure.EXAMPLE)
        config["server"].update(address=str(interface.ip), hostname="reclaim.local")
        config["weather"]["enabled"] = False
        config["location"]["timezone"] = "UTC"
        for key in config["network"]:
            config["network"][key] = [str(interface.network)]
        configure.validate(config)
    # Do not persist a mistyped address that the host cannot serve.
    with socket.socket() as probe:
        probe.bind((config["server"]["address"], 0))
    tmp = CONFIG.with_suffix(".tmp")
    tmp.write_text(json.dumps(config))
    tmp.chmod(0o644)
    tmp.replace(CONFIG)
    return config


def credentials(server):
    for name in ("admin.key", "reader.key"):
        path = KEYS / name
        if not path.exists():
            with path.open("x") as f:
                f.write(secrets.token_hex(32) + "\n")
    key, cert = KEYS / "server.key", KEYS / "server.crt"
    if not key.exists() and not cert.exists():
        host, ip = server["hostname"], server["address"]
        subprocess.run(["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt",
                        "ec_paramgen_curve:prime256v1", "-nodes", "-days", "365",
                        "-subj", f"/CN={host}", "-addext", f"subjectAltName=IP:{ip},DNS:{host}",
                        "-addext", "basicConstraints=critical,CA:FALSE",
                        "-addext", "extendedKeyUsage=serverAuth",
                        "-keyout", str(key), "-out", str(cert)], check=True)
    if not key.exists() or not cert.exists():
        raise RuntimeError("Restore the missing server certificate or key from backup")
    subprocess.run(["openssl", "x509", "-in", str(cert), "-noout", "-fingerprint", "-sha256"], check=True)


def jobs(directory):
    # Each request file also triggers an immediate pass after dashboard changes.
    running, seen = {}, {}

    def shutdown(*_):
        for proc in running.values():
            proc.terminate()
        for proc in running.values():
            proc.wait(timeout=5)
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, shutdown)
    while True:
        for name, interval in INTERVALS.items():
            if name in running:
                status = running[name].poll()
                if status is None:
                    continue
                del running[name]
                if status:
                    print(f"{name} job exited with status {status}", file=sys.stderr)
            try:
                stamp = (directory / (name + ".request")).stat().st_mtime_ns
            except FileNotFoundError:
                stamp = None
            slot = (int(time.time()) // interval, stamp)
            if seen.get(name) == slot:
                continue
            seen[name] = slot
            script = {"display": "browser", "readwise": "readwise_sync"}.get(name, name)
            args = ["--scheduled"] if name == "readwise" else []
            running[name] = subprocess.Popen([sys.executable, script + ".py", *args])
        time.sleep(2)


def main(role):
    os.umask(0o077)
    if role != "check":
        config = configuration() if role == "dashboard" else configure.load(CONFIG)
        configure.build(config, BUNDLE)
    os.chdir(BUNDLE)
    sys.path.insert(0, str(BUNDLE))
    import network
    import runtime
    if role == "jobs":
        jobs(runtime.DB.parent)
    elif role == "check":
        settings = network.read()
        ip = settings["bind"] if settings["bind"] != "*" else "127.0.0.1"
        port = settings["port" if sys.argv[2] == "dashboard" else "display_port"]
        socket.create_connection((ip, port), timeout=3).close()
    elif role in ("dashboard", "display"):
        if role == "dashboard":
            credentials(runtime.SERVER)
            settings = network.read()
            host = network.advertised(runtime.SERVER["address"])
            print(f"Dashboard https://{host}:{settings['port']}/")
        os.execv(sys.executable, [sys.executable, "serve.py", role])
    else:
        raise ValueError("Unknown service")


if __name__ == "__main__":
    main(sys.argv[1])
