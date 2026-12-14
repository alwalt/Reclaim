# Reclaim on Proxmox VE

This standalone installer is maintained by Reclaim. It uses the native Debian installer inside an unprivileged LXC. It is independent of the Proxmox VE Community Scripts project.

## Before installing

Use an amd64 Proxmox VE node with a Linux bridge, a trusted private LAN with DHCP, internet access and storage for a Debian 13 template and a 4 GiB container. Automatic setup expects one IPv4 default route and one private address with a /24 through /30 subnet. For other networks, create a Debian 13 guest manually and use [advanced setup](../README.md#advanced-setup).

Any device on the allowed subnet can create the first administrator account until you claim it. Shared cards are readable on that subnet. Keep the service on a trusted LAN.

## Create a container

In **Proxmox → node → Shell**, run as root. You can [review the host script](reclaim-lxc.sh) before running it.

```sh
curl -fsSL https://raw.githubusercontent.com/alwalt/Reclaim/main/proxmox/reclaim-lxc.sh -o /root/reclaim-lxc.sh && bash /root/reclaim-lxc.sh
```

Review the proposed container and release before confirming. The installer picks the next available cluster ID, uses an existing Debian 13 amd64 template or downloads one with Proxmox, and verifies the release archive against its published SHA-256 checksum. It extracts the application inside the new guest. Defaults are 1 CPU core, 512 MiB RAM, 256 MiB swap, a 4 GiB root disk, nesting enabled, IPv4 DHCP and start on boot.

| Option | Effect |
| --- | --- |
| `--dry-run` | Check the plan and download integrity without creating or changing a guest. |
| `--id 150` | Request a specific unused container ID. |
| `--hostname reclaim-test` | Choose a guest hostname. The default is `reclaim`. |
| `--storage my-pool` | Select root disk storage. The default is active `local-lvm` or the only active rootdir store. |
| `--template-storage local` | Choose a storage supporting container templates. |
| `--bridge vmbr0` | Select a Linux bridge. |
| `--no-onboot` | Leave host boot startup disabled. |
| `--version v0.16.1` | Select a specific published release instead of the latest stable release. |
| `--yes` | Skip the confirmation prompt for automation. |

The installer prints the HTTPS dashboard address, certificate fingerprint and network details. Follow [browser setup](../README.md#browser-setup) promptly. Reserve the assigned IP using the MAC in the printed network configuration. Use `pct enter ID` from the Proxmox node shell for guest administration. Replace ID with the number printed by the installer.

## Update a guest

Back up the guest first. Use the saved host script and the ID of the running Reclaim container. For example, if its ID is 150, run these commands in the node shell.

```sh
bash /root/reclaim-lxc.sh --update 150 --dry-run
bash /root/reclaim-lxc.sh --update 150
```

The update checks for an unprivileged Debian 13 guest with an existing Reclaim deployment. It fetches the latest stable release on demand, runs the installer with the saved configuration and restarts the application. No unattended update job is installed. Update the Tampermonkey script from **Browser installation**. To see the last release installed by this helper, run `pct exec 150 -- cat /opt/reclaim/RELEASE`.

## Troubleshooting

If installation stops after creating a container, it leaves the guest available for inspection. Check `pct status ID`, `pct config ID` and `pct enter ID`. Inside the guest check `ip -4 route` and `systemctl status reclaim reclaim-weather-public`. Fix DHCP, storage or DNS problems before retrying. A plain create command allocates another ID. If the deployment already exists, use the update command. Otherwise finish the [Debian installation](../README.md#quick-install-on-debian-13) inside the guest.

Tested on Proxmox VE 9.0.10 with a cached Debian 13 amd64 template, including a fresh installation of v0.15.2, an upgrade to v0.16.1 and a guest reboot.
