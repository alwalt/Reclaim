"""Each unprivileged systemd listener restarts itself after a network save."""
import sys
import threading
import time
import uvicorn
import network
import runtime
from ipaddress import IPv4Network


def main(role):
    settings=network.current=network.read()
    runtime.LIVE=True
    runtime.ADMIN=tuple(map(IPv4Network,settings["admin_subnets"]))
    runtime.DISPLAY=tuple(map(IPv4Network,settings["allowed_subnets"]))
    target,port={
        "dashboard":("app:app",settings["port"]),
        "display":("weather_public:app",settings["display_port"]),
        "http":("app:http_dashboard",runtime.SERVER.get("http_port")),
    }[role]
    tls=dict(ssl_keyfile="/etc/reclaim/server.key",ssl_certfile="/etc/reclaim/server.crt") if role=="dashboard" else {}
    server=uvicorn.Server(uvicorn.Config(target,host="0.0.0.0" if settings["bind"]=="*" else settings["bind"],
        port=port,proxy_headers=False,access_log=False,server_header=False,limit_concurrency=24,
        factory=role=="http",**tls))
    def watch():
        while not server.should_exit:
            time.sleep(2)
            try:
                if network.read()!=settings:
                    server.should_exit=True
            except (OSError,ValueError):
                continue
    threading.Thread(target=watch,daemon=True).start()
    server.run()


if __name__=="__main__":
    main(sys.argv[1])
