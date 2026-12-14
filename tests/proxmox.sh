#!/usr/bin/env bash
# Non-mutating host installer checks. Run on an ordinary Linux CI runner.
set -euo pipefail
cd "$(dirname "$0")/.."
script=proxmox/reclaim-lxc.sh
bash -n "$script"
bash "$script" --help | grep -F -- '--update ID' >/dev/null
reject() {
  local match=$1 output
  shift
  if output=$(bash "$script" "$@" --dry-run 2>&1); then
    echo "Unexpected success for $*" >&2
    exit 1
  fi
  [[ $output == *"$match"* ]] || { echo "$output" >&2; exit 1; }
}
reject 'Invalid container ID' --id 0
reject 'Invalid container ID' --update bad
reject 'Do not combine' --update 150 --id 150
reject 'Do not combine' --no-onboot --update 150
reject 'Missing value' --storage
reject 'Invalid bridge name' --bridge 'vmbr0,tag=20'
reject 'Use --version' --version ../bad
reject 'lowercase hostname' --hostname 'a b'
echo 'PASS Proxmox host script syntax, help and argument guards'
