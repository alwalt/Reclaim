"""Integration checks for a disposable Docker project only. Run in the dashboard container."""
import json
from pathlib import Path
import secrets
import ssl
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

address = json.loads(Path("/var/lib/reclaim-network/docker.json").read_text())["server"]["address"]
origin = f"https://{address}:8443"
ctx = ssl.create_default_context(cafile="/etc/reclaim/server.crt")
headers = {"Origin": origin, "Content-Type": "application/json"}


def request(path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    with urlopen(Request(origin + path, data, headers), context=ctx, timeout=5) as response:
        return response.read()


def check_feed():
    for _ in range(45):
        try:
            with urlopen(f"http://{address}:8080/cards", timeout=3) as response:
                data = json.load(response)
                if data["policy"]["rotation"] == 8:
                    print("Feed refreshed. Card count", len(data["cards"]))
                    return
        except (HTTPError, URLError):
            pass
        time.sleep(1)
    raise AssertionError("No updated display snapshot")


def run(initialize):
    marker = Path("/var/lib/reclaim/.docker-test")
    if initialize:
        with marker.open("x") as f:
            f.write(secrets.token_urlsafe(32))
    user = dict(username="compose-test", password=marker.read_text())
    assert json.loads(request("/health"))["ok"]
    assert (origin + "/Reclaim.user.js").encode() in request("/Reclaim.user.js")
    if initialize:
        assert json.loads(request("/dashboard/setup", user))["ok"]
    headers["X-Reclaim-Session"] = json.loads(request("/dashboard/login", user))["session"]
    state = json.loads(request("/dashboard/settings"))
    if initialize:
        state["config"]["rotation"] = 8
        request("/dashboard/settings", dict(config=state["config"], revision=state["revision"]))
    else:
        assert state["config"]["rotation"] == 8
        marker.unlink()
    check_feed()
    health = json.loads(request("/dashboard/system"))
    levels = {row["name"]: row["level"] for row in health["rows"]}
    assert levels["Browser feed"] == "ok" and levels["HTTPS certificate"] == "ok"
    software = health["software"]
    assert software["method"] == "Docker"
    assert software["installed"] == software["userscript"] == "v" + Path("/app/VERSION").read_text().strip()
    print("PASS dashboard login, userscript origin, settings and job dispatch")


if __name__ == "__main__":
    run(sys.argv[1] == "setup")
