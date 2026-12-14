"""Apply an explicit network repair as the service user."""
import ipaddress
import json
import os
from pathlib import Path
import sys
import tempfile


def retarget(path, name, server, networks):
    # Run as the service account, never as root in its writable settings folder.
    if os.geteuid() == 0:
        raise ValueError("Listener settings must be written by the service user")
    if path.exists():
        settings = json.loads(path.read_text())
    else:
        settings = dict(networks, port=server["port"], display_port=server["display_port"],
                        bind=server["address"] if ipaddress.ip_address(server["address"]).is_loopback else "*")
    settings["hostname"] = "" if name == "ip" else name
    if settings["bind"] != "*":
        settings["bind"] = server["address"]
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        json.dump(settings,out)
        os.fchmod(out.fileno(),0o644)
    Path(out.name).replace(path)


if __name__ == "__main__":
    directory = Path(__file__).resolve().parent
    sys.path.insert(0, str(directory))
    import network
    config = network.runtime.CONFIG
    retarget(network.FILE, sys.argv[1],config["server"],config["network"])
