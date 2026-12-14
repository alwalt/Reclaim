#!/bin/bash
# Build and install from a checkout on the target server.
set -euo pipefail
cd "$(dirname "$0")"
if (( EUID != 0 )); then echo "Run sudo bash install.sh on the server." >&2; exit 1; fi
if [[ ! -d /run/systemd/system ]]; then echo "Reclaim needs a server running systemd." >&2; exit 1; fi
upgrade=false
if [[ ${1:-} == --repair-network ]]; then
    shift
    [[ $# == 1 || ( $# == 2 && $2 == --renew-certificate ) ]] || { echo "Expected DNS name or ip, optionally --renew-certificate"; exit 1; }
    upgrade=true
elif (( $# == 0 )); then
    if [[ -e /opt/reclaim/deployment.json ]]; then
        upgrade=true
    elif [[ -e /etc/reclaim || -e /var/lib/reclaim ]]; then
        echo "Existing installation detected. Supply --config /path/to/config.yaml." >&2
        exit 1
    else
        set -- --auto
    fi
elif [[ $# == 2 && $1 == --config && $2 == /opt/reclaim/deployment.json ]]; then
    shift 2
    upgrade=true
elif [[ $# != 2 || $1 != --config ]]; then
    echo "Usage: sudo bash install.sh [--config /absolute/path/to/config.yaml]" >&2
    exit 1
fi
if [[ -f /etc/debian_version && $(cut -d. -f1 /etc/debian_version) == 13 ]]; then
    packages=(python3 python3-yaml python3-fastapi python3-pydantic python3-uvicorn iproute2 openssl ca-certificates tzdata)
    missing=()
    for package in "${packages[@]}"; do
        if [[ $(dpkg-query -W -f='${Status}' "$package" 2>/dev/null || true) != 'install ok installed' ]]; then
            missing+=("$package")
        fi
    done
    if (( ${#missing[@]} )); then
        apt-get update
        DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}"
    fi
fi
/usr/bin/python3 -I -c 'import sys, yaml, fastapi, pydantic, uvicorn
if sys.version_info < (3,11) or not pydantic.VERSION.startswith("2."):
    sys.exit("Reclaim requires Python 3.11+ and Pydantic 2.")'
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
if $upgrade; then
    /usr/bin/python3 -I network_repair.py --output "$stage" "$@"
else
    /usr/bin/python3 -I configure.py "$@" --output "$stage"
fi
if $upgrade && (( $# )); then
    bash "$stage/install.sh" "$1"
else
    bash "$stage/install.sh"
fi
