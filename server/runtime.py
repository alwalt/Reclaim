"""Read the validated deployment bundle. Source-tree tests use the public example."""
import hashlib
from ipaddress import IPv4Network
import json
from pathlib import Path

file=Path(__file__).with_name("deployment.json")
if file.is_file():
    CONFIG=json.loads(file.read_text())
elif Path(__file__).parent.name=="server" and (file.parent.parent/"config.example.yaml").is_file():
    import yaml
    CONFIG=yaml.safe_load((file.parent.parent/"config.example.yaml").read_text())
else:
    raise RuntimeError("Missing deployment.json. Run configure.py and install the generated bundle.")

LIVE=False
SERVER=CONFIG["server"]
# Older deployments issued a mandatory code. Keep that behavior on upgrades.
REQUIRE_SETUP_CODE=SERVER.get("require_setup_code",True)
HTTP_ORIGIN="http://{}:{}".format(SERVER["address"],SERVER["http_port"]) if SERVER.get("http_port") else None
LOCATION=CONFIG["location"]
WEATHER=CONFIG["weather"]
DB=Path(CONFIG["database"]["path"])
ADMIN=tuple(map(IPv4Network,CONFIG["network"]["admin_subnets"]))
DISPLAY=tuple(map(IPv4Network,CONFIG["network"]["allowed_subnets"]))
ORIGIN="https://{}:{}".format(SERVER["address"],SERVER["port"])
SOURCES={("word" if key=="vocabulary" else "highlight" if key=="readwise" else key):value
         for key,value in CONFIG["sources"].items()}


def fingerprint(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True).encode()).hexdigest()[:16]


WEATHER_ID=fingerprint([LOCATION,WEATHER])
DISPLAY_ID=fingerprint([LOCATION["timezone"],SOURCES,str(DB)])
