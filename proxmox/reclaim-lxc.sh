#!/usr/bin/env bash
# Standalone Reclaim installer for the Proxmox VE host.
set -euo pipefail
usage() {
  cat <<'HELP'
Run as root on the Proxmox VE host.
  bash reclaim-lxc.sh [--id ID] [--hostname NAME] [--bridge vmbr0]
                      [--storage NAME] [--template-storage local] [--no-onboot]
  bash reclaim-lxc.sh --update ID
  Both modes accept --version vX.Y.Z, --dry-run and --yes.
  Default: latest release, unprivileged Debian 13 amd64, 1 core, 512 MiB RAM,
  256 MiB swap, 4 GiB disk, IPv4 DHCP and automatic startup on host boot.
HELP
}
fail() { printf 'Reclaim: %s\n' "$*" >&2; exit 1; }
need_value() { [[ -n ${2:-} && $2 != -* ]] || fail "Missing value for $1"; }
id= update= storage= bridge=vmbr0 templates=local name=reclaim version=latest
onboot=1 dry=0 yes=0 creation_options=0
while (($#)); do
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --yes) yes=1 ;;
    --dry-run) dry=1 ;;
    --no-onboot) onboot=0; creation_options=1 ;;
    --version) need_value "$@"; version=$2; shift ;;
    --update) need_value "$@"; [[ -z $update ]] || fail 'Only one update ID is allowed'; update=$2; shift ;;
    --id|--hostname|--bridge|--storage|--template-storage)
      need_value "$@"; creation_options=1
      case "$1" in
        --id) id=$2 ;;
        --hostname) name=$2 ;;
        --bridge) bridge=$2 ;;
        --storage) storage=$2 ;;
        --template-storage) templates=$2 ;;
      esac
      shift ;;
    *) fail "Unknown option $1. See --help." ;;
  esac
  shift
done
[[ -z $update || $creation_options == 0 ]] || fail 'Do not combine --update with creation options.'
[[ $version == latest || $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail 'Use --version vX.Y.Z'
[[ $name =~ ^[a-z]([a-z0-9-]{0,61}[a-z0-9])?$ ]] || fail 'Use a lowercase hostname without a domain.'
[[ $bridge =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$ ]] || fail 'Invalid bridge name'
[[ ${update:-$id} == "" || ${update:-$id} =~ ^[1-9][0-9]{2,8}$ ]] || fail 'Invalid container ID'
((EUID == 0)) || fail 'Run as root in the Proxmox node shell.'
for tool in pct pvesh pvesm pveam curl sha256sum flock; do
  command -v "$tool" >/dev/null || fail "Missing $tool. Run on Proxmox VE."
done
[[ $(dpkg --print-architecture) == amd64 ]] || fail 'This installer supports amd64 hosts.'
# Unprivileged template extraction must traverse the directories pct creates.
umask 022
exec 9>/run/lock/reclaim-lxc.lock
flock -n 9 || fail 'Another Reclaim installer is running.'
work=$(mktemp -d)
created=0
finish() {
  local result=$?
  rm -rf -- "$work"
  if ((result && created)); then
    echo "Installation incomplete. CT $id was retained for inspection. Check pct status $id and pct enter $id." >&2
  fi
}
trap finish EXIT
active_storage() {
  pvesm status --content "$1" | awk 'NR>1 && $3=="active" {print $1}'
}
guest() { pct exec "$id" -- "$@"; }
if [[ -n $update ]]; then
  id=$update
  [[ $(pct status "$id") == 'status: running' ]] || fail "CT $id must be running."
  pct config "$id" | grep -x 'unprivileged: 1' >/dev/null || fail 'Expected an unprivileged container.'
  guest bash -ec 'source /etc/os-release; [[ $ID == debian && $VERSION_ID == 13 ]]
    test -s /opt/reclaim/deployment.json && test -s /etc/systemd/system/reclaim.service' ||
      fail "CT $id is not a Debian 13 Reclaim installation."
  echo "Update Reclaim in CT $id. This restarts the application. Back up the container first."
else
  id=${id:-$(pvesh get /cluster/nextid)}
  [[ $id =~ ^[1-9][0-9]{2,8}$ ]] || fail 'Could not allocate a valid ID.'
  pvesh get /cluster/nextid --vmid "$id" >/dev/null || fail "ID $id is unavailable."
  [[ -d /sys/class/net/$bridge/bridge ]] || fail "Linux bridge $bridge not found. Use --bridge."
  disks=$(active_storage rootdir)
  if [[ -z $storage ]]; then
    if grep -qxF local-lvm <<<"$disks"; then storage=local-lvm
    elif [[ -n $disks && $disks != *$'\n'* ]]; then storage=$disks
    else fail "Choose --storage from these active rootdir stores: $disks"; fi
  fi
  grep -qxF -- "$storage" <<<"$disks" || fail "Unavailable container storage: $storage"
  active_storage vztmpl | grep -xF -- "$templates" >/dev/null || fail "Unavailable template storage: $templates"
  template=$(pveam list "$templates" | awk '$1 ~ /:vztmpl\/debian-13-standard_.*_amd64\.tar\.(zst|xz|gz)$/ {print $1}' | sort -V | tail -1)
  echo "Create CT $id ($name) on $storage using $bridge and DHCP. Start on boot = $onboot."
  echo "Unprivileged Debian 13, 1 core, 512 MiB RAM, 256 MiB swap, 4 GiB disk."
  echo "Use a trusted LAN. Anyone on the allowed subnet can claim initial setup and read shared cards."
  echo "Template: ${template:-download Debian 13 to $templates}"
fi
repo=https://github.com/alwalt/Reclaim/releases
fetch() { curl -fsSL --proto '=https' --proto-redir '=https' --retry 2 --max-time 90 "$@"; }
if [[ $version == latest ]]; then
  location=$(fetch -o /dev/null -w '%{url_effective}' "$repo/latest")
  version=${location##*/}
  [[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail 'Cannot resolve the latest stable release.'
fi
archive="Reclaim-${version#v}.tar.gz"
echo "Release $version"
fetch "$repo/download/$version/SHA256SUMS" -o "$work/sums"
hash=$(awk -v file="$archive" '$2==file {print $1}' "$work/sums")
[[ $hash =~ ^[0-9a-f]{64}$ ]] || fail 'No unique checksum for this release.'
fetch "$repo/download/$version/$archive" -o "$work/$archive"
(cd "$work"; printf '%s  %s\n' "$hash" "$archive" | sha256sum -c -)
if ((dry)); then echo 'Dry run complete. No container changes.'; exit 0; fi
if ((!yes)); then
  read -r -p 'Continue? [y/N] ' answer </dev/tty || fail 'Interactive confirmation required. See --help.'
  [[ $answer == y || $answer == Y ]] || exit 0
fi
if [[ -z $update ]]; then
  if [[ -z $template ]]; then
    pveam update
    file=$(pveam available --section system | awk '$2 ~ /^debian-13-standard_.*_amd64\.tar\.(zst|xz|gz)$/ {print $2}' | sort -V | tail -1)
    [[ -n $file ]] || fail 'No Debian 13 amd64 template found.'
    pveam download "$templates" "$file"
    template="$templates:vztmpl/$file"
  fi
  pct create "$id" "$template" --hostname "$name" --unprivileged 1 --features nesting=1 \
    --cores 1 --memory 512 --swap 256 --rootfs "$storage:4" --onboot "$onboot" \
    --net0 "name=eth0,bridge=$bridge,ip=dhcp,ip6=manual,type=veth"
  created=1
  pct start "$id"
fi
for attempt in {1..60}; do
  if guest bash -c 'test -d /run/systemd/system && ip -4 route show default | grep -q "^default "' 2>/dev/null; then break; fi
  ((attempt < 60)) || fail "CT $id has no IPv4 default route. Check the bridge and DHCP."
  sleep 2
done
# Extract and execute application code inside the guest only.
guest bash -c '
  set -euo pipefail
  dir=$(mktemp -d)
  trap "rm -rf -- $dir" EXIT
  tar -xzf - --strip-components=1 -C "$dir"
  if [[ -f "$dir/VERSION" && "v$(cat "$dir/VERSION")" != "$1" ]]; then
    echo "Archive version does not match the requested release" >&2
    exit 1
  fi
  bash "$dir/install.sh" </dev/null
  systemctl is-active --quiet reclaim.service
  systemctl is-active --quiet reclaim-weather-public.service
  printf "%s\n" "$1" > /opt/reclaim/RELEASE
' bash "$version" < "$work/$archive"
echo "Reclaim $version is running in CT $id. Open the printed dashboard address."
if [[ -z $update ]]; then
  echo 'Claim the admin account now. Reserve the DHCP address for this MAC:'
  pct config "$id" | grep '^net0:'
fi
