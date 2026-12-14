# Docker Compose

Run the same Reclaim server, browser setup wizard and scheduled content jobs on a Linux host with Docker Engine and Compose v2. The dashboard and display use [host networking](https://docs.docker.com/engine/network/drivers/host/) to see the LAN address and client IPs. Use a dedicated, trusted LAN host. This setup targets Linux. Docker Desktop and rootless networking have not been tested.

## Install

Use a checkout containing `compose.yaml` and `Dockerfile`. On the server, from the project root, run

```sh
docker compose up -d --build --wait
docker compose logs dashboard
```

Leave TCP ports 8443 and 8080 available. Host networking binds the listeners directly without a Docker port mapping. Restrict inbound traffic to the intended network. Never forward these ports from the internet. Anyone on the allowed subnet can claim a fresh installation until you create the administrator account. The HTTP feed contains shared card text and requires no password.

Open the printed HTTPS address, compare the certificate fingerprint with the dashboard log, and follow [browser setup](../README.md#browser-setup). To copy the public certificate on the server, use `docker compose cp dashboard:/etc/reclaim/server.crt ./server.crt`. Keep private keys inside the credentials volume.

### Network selection

Automatic first boot expects one default IPv4 route and one private IPv4 address on that interface with a /24 to /30 subnet. Reserve a stable address on the router before starting. For a host with multiple interfaces, set the host address and prefix on first launch. Replace the example with the actual private address of the Docker host.

```sh
RECLAIM_LAN=192.168.50.25/24 docker compose up -d --build --wait
```

The address becomes the certificate IP. The corresponding subnet sets the initial administrator and display access limits. For testing on the server only, use `RECLAIM_LAN=127.0.0.1/32`. The network volume stores the initial settings, so later changes to this variable have no effect. Use **Network** in the dashboard for listener settings. For a changed address, see Network repair below.

## Services and backup

- **dashboard** handles HTTPS, administrator sign-in, content settings and browser installation.
- **jobs** runs the same Python import and publishing commands as the native timers. It checks for manual refresh requests every two seconds. Actual refresh intervals follow dashboard settings.
- **display** serves the HTTP feed and preview. It runs under a separate user with read-only snapshot and network volumes. It has no library or credentials mount.

Check status with `docker compose ps` and logs with `docker compose logs --tail 50`. All services use `restart: unless-stopped`. Enable Docker on host boot. Changing listener settings can briefly restart the dashboard and display.

The default Compose project name is `reclaim`. Keep the same project name across upgrades. Stop the stack with `docker compose down` and back up the named volumes `reclaim_library`, `reclaim_credentials` and `reclaim_network` together. Keep backups private. The library includes the SQLite database, administrator password record and optional Readwise token. The other two volumes hold the certificate and keys, plus the initial configuration and network overrides. The `cards` and `forecast` volumes are regenerable caches. **Removing the volumes deletes persistent data.** A native Debian or LXC library is separate and is never imported automatically.

## Update from source

Back up the volumes, use an updated checkout and run `docker compose up -d --build --force-recreate --wait`. Check the dashboard, then update the userscript through **Browser installation**. Use the prior checkout and your backup for rollback if needed.

## Prebuilt Linux amd64 images

GitHub Actions tests the image before pushing it to `ghcr.io/alwalt/reclaim`. The `edge` tag tracks main and `sha-<full commit hash>` identifies a tested build. Stable version tags and `latest` start with the first release that includes this workflow. Older releases have no images. To use a published image you can access, set `RECLAIM_IMAGE` in the project’s `.env` file and pull it explicitly.

```sh
docker pull ghcr.io/alwalt/reclaim:edge
RECLAIM_IMAGE=ghcr.io/alwalt/reclaim:edge docker compose up -d --no-build --wait
```

Use the same image setting for subsequent Compose commands. If registry access is unavailable, the source build above works independently.

## Network repair

The dashboard can follow a single replacement IP within the original admin network when recreated. Existing certificate trust is preserved. If the HTTPS hostname or IP needs to change, back up the persistent volumes first. Set up DNS, then run these commands using the current image and the same Compose project. Substitute `ip` for the hostname to advertise a reserved IP. Omit `--renew-certificate` if your certificate already matches.

```sh
docker compose down
docker compose run --rm --no-deps --entrypoint python3 dashboard /app/network_repair.py reclaim.home.arpa --renew-certificate
docker compose up -d
```

Verify the certificate fingerprint and trust the replacement on admin devices. Reinstall the generated userscript if its update address changed. Never delete the persistent volumes during this procedure.
