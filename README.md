# Reclaim

> **Standalone Chrome alpha** · [Install and test the extension](extension/README.md). It runs without a server or Tampermonkey. The instructions below cover the self-hosted edition.

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=flat&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/alwalt)

Reclaim turns ad space into reading breaks. Its Tampermonkey userscript fills empty ad slots and replaces sponsored posts in the Reddit feed with book highlights, vocabulary, history, Wikipedia excerpts, and weather cards.

**[Try the offline demo](demo/index.html)** · [Integrations](#integrations) · [Browser controls](#browser-controls) · [Docker Compose](#docker-compose) · [Proxmox LXC](#proxmox-lxc) · [Self-hosting](#self-hosting) · [Development](#development)

![A Readwise highlight from Seneca’s On the Shortness of Life in place of a sponsored post in Reddit’s dark mode feed](docs/screenshots/reddit-readwise.png)

## Try it in a minute

1. Download the repository and open `demo/index.html` in a browser.
2. Switch between **Empty slots** and **With Reclaim** to compare the layouts.
3. Pick a card type or click **Next →**. Try the hourly and weekly weather views, then resize the window to see how the cards fit a narrow column.

The demo uses sample content and works offline without an extension, server, or account.

## How it works

Reclaim works alongside an ad blocker. It looks for recognizable ad markers and checks whether the space is empty. By default, **Restore** can add space where your blocker collapsed an ad. Choose **Fill** to use only visible slots at least 220 × 80 pixels.

Choose **Display → Browser default**. Dropdowns save immediately across tabs. If this site has its own setting, choose **Use browser setting on this site** to clear it. Only the domain list needs **Save exclusions**. **This site** shows the active mode. Choose a different mode for that site, or select **Reset to browser setting** to follow the browser again. Changes apply across tabs. Excluded domains stay off.

- **Off** removes Reclaim cards and leaves your blocker in control.
- **Fill** uses existing spaces and skips sponsored posts.
- **Restore** also inserts cards beside suitable collapsed placeholders and replaces verified Reddit feed ads. It can shift surrounding text. A removed element leaves no reliable anchor.

Use **This site → Pause Reclaim across this browser** to take a break for 15 minutes, an hour, until local midnight or until you resume. A pause preserves your site choices.

| Component | Role |
| --- | --- |
| [Userscript template](browser/Reclaim.user.js.template) | Finds eligible slots, renders cards, and stores browser preferences. |
| [Display service](server/weather_public.py) | Serves read-only snapshots of cards and weather to browsers. |
| [Content jobs](server/) | Import Readwise highlights, collect daily learning cards, and refresh forecasts. |
| [Dashboard](server/dashboard.html) | Manages shared schedules, batch sizes, and content distribution. |

### Rotation and refresh

Open **Dashboard → Shared cards** to choose Readwise, history, Wikipedia, vocabulary and weather across all browsers. Click **Save settings**. Active, connected browsers normally update within ten minutes. Offline browsers may keep cached content for up to 48 hours.

Hiding Readwise preserves the library and scheduled imports. Switching off weather stops server downloads. Site exclusions, appearance and cycling stay in each browser.

The browser alternates between enabled [integrations](#integrations), or you can set target percentages in the dashboard. When a source is unavailable, the other enabled sources fill its share.

Click **Next →** to advance one card. Optional automatic cycling changes the visible card without requesting a fresh quote from Readwise.

### Browser profiles

**All shared** follows the global selection. Under **Dashboard → Browser profiles**, edit the starter profiles or add a name and select sources. Click **Save settings**. Work starts with history and vocabulary. Kitchen starts with Readwise and weather. Switching off a global source removes it from every profile.

![Reclaim dashboard with all five shared sources enabled and a Work profile limited to history and vocabulary](docs/screenshots/dashboard.png)

Choose **Tampermonkey → Reclaim → Profile** in each browser. The selection persists across tabs and restarts. Each request asks the server for that profile’s cards. If a profile is removed, browsers using it stop displaying cards on their next successful refresh until you choose another profile. Anyone with display access can see the names and choose any profile. Keep private information out of profile names.

## Integrations

The Reclaim server fetches content for all connected browsers. Select **Integrations** in the sidebar to connect Readwise or set a forecast location. On small screens, open **Menu** first. Choose what appears under **Dashboard → Shared cards** and adjust timing under **Refresh schedule**. Each browser can select a [profile](#browser-profiles) from the Tampermonkey menu.

| Source | What you get | Setup | Default refresh |
| --- | --- | --- | --- |
| [Readwise](#readwise) | Highlights from your library | Readwise access token | Daily at 4 AM |
| [Wikipedia](#wikipedia-and-wiktionary) | Up to five historical events and five random article introductions | No API key | Daily at midnight |
| [Wiktionary](#wikipedia-and-wiktionary) | One word of the day with its definition | No API key | Daily at midnight |
| [Open-Meteo](#weather) | Current conditions, hourly and weekly forecasts, and air quality | Choose a location. No API key required. | Every 30 minutes to three hours, depending on the data |

### Readwise

1. Get your [Readwise access token](https://readwise.io/access_token).
2. Open **Integrations → Readwise**, paste the token and select **Connect**.
3. Reclaim verifies the token and starts the first import. Check the completion time and change counts in the dashboard. Use **Sync now** to fetch changes between scheduled imports.

By default, Reclaim selects eight highlights from the local library every six hours. Rotating the selection does not contact Readwise.

For more variety, choose **Dashboard → Quotes & learning → Readwise selection → Shuffle full library** and save. Use a current userscript. Each browser requests up to 20 highlights at a time from the local server. The next page becomes available when all highlights on the current page have been seen. Import timing stays independent.

A placed highlight counts after three continuous seconds at least 50% in view with the tab focused, or when you click **Next**. Preview, cached and off-screen cards do not count. This measures an opportunity to read. Progress stays in Tampermonkey across tabs and profiles using the same feed. Other browsers have independent progress. Open **Preview** to check progress or reshuffle. Changes to active library membership start a new pass.

**Privacy** — Shuffle makes all active highlights retrievable in pages by anyone who can access the feed. Enable it only on a trusted network. The feed remains read-only and receives a page number, shuffle cycle and library fingerprint. No reading timestamps or visited website addresses are submitted.

Use one Readwise account per library. **Disconnect** removes the active token and stops sharing highlights in new batches. Previously imported highlights and cached cards remain. Revoke the token at Readwise if needed.

### Wikipedia and Wiktionary

These sources work without an account. Under **Dashboard → Shared cards**, enable any combination of the following and click **Save settings**.

- **History** shows events that happened on this date, drawn from English Wikipedia.
- **Wikipedia** shows short introductions to randomly selected English Wikipedia articles.
- **Vocabulary** shows the English Wiktionary word of the day and its definition.

Each card links to its source. Change **Refresh schedule → New learning day** to choose when the daily selection rolls over in your schedule time zone.

### Weather

1. Open **Integrations → Shared weather**. Search for a city or postal code and select a result.
2. Choose temperature and wind speed units, then click **Save weather**.
3. Enable **Weather** under **Shared cards** and click **Save settings**.

By default, Reclaim refreshes current conditions and the hourly forecast every 30 minutes, air quality every hour and the seven-day outlook every three hours. Browsers share the forecast and can choose their own layout.

The forecast uses the selected city’s time zone. Your Readwise and learning schedules stay in the dashboard’s time zone. **Advanced location settings** lets you edit the city label, coordinates and forecast time zone manually. Open-Meteo receives the search term and forecast coordinates. Location data comes from GeoNames via [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api).

## Browser controls

Open **Tampermonkey → Reclaim** on a page where the script is enabled.

| Section | What you can do |
| --- | --- |
| **Preview** | Browse available cards and sync the latest published set. |
| **Profile** | Switch profiles and check loaded sources and page placement. |
| **This site** | Inspect placements, override the browser default, or temporarily pause all sites. |
| **Display** | Choose a default placement, set a theme and weather layout, limit cards per page, cycle every 30, 60, or 120 seconds, and exclude domains. |
| **My rules** | Try, edit, disable, delete, import or export personal placement rules. |
| **Server** | Test the connection or change the feed address. |

Cycling is off by default. When enabled, it pauses for hidden tabs, off-screen cards, and cards you’re interacting with. The script only displays server-provided content. Older local notes and CSV entries remain on the device and are never uploaded or displayed.

### Inspect a placement

Open **Tampermonkey → Reclaim → This site → Inspect placement**. Point to a reserved space or an existing card. Green means eligible or placed, amber means skipped, red means protected and blue means no rule matched. Click to freeze the details. Choose **Pick another** to continue or press **Esc** to leave.

**Copy rule** copies a matching rule or a suggested selector for review. The button stays hidden when there is no reliable selector. **Copy diagnostics** includes the hostname, dimensions, placement decision and any detected ad ID or rule. Review the text before sharing.

### Personal rules

When the inspector suggests a new rule, choose **Try rule** to preview it in the current tab. **Save rule** adds it directly to Tampermonkey. Existing matches already have a rule, so the inspector offers copying and reporting instead.

Open **My rules** to edit the list. Use one [ReclaimList rule](rules/README.md) per line. For example, `example.org##div.sidebar-ad` targets an empty space on example.org and its subdomains. A matching exception such as `example.org#@#div.ad-banner` cancels that selector. Page content checks still apply.

- Place the cursor on a rule and click **Toggle line** to disable or re-enable it. Delete the line to remove it.
- **Try rules** temporarily applies the draft. Choose **Edit rules** to refine it, **Save rules** to keep it or **Undo** to discard it. Esc and reload also end the trial.
- **Import** appends a plain text file for review. **Export** saves a copy of the editor contents, including disabled lines. The limit is 200 active rules and 64 KiB per list.
- Saved rules stay with this userscript in the current browser profile. They persist across script updates. Use export and import to transfer them to another browser.

### Share a placement problem

Choose **Report website** to review a local preview. **Open GitHub draft** sends the displayed site and diagnostic details to GitHub in the draft URL. Remove sensitive information before sharing and submit the issue yourself on GitHub. The draft omits page paths, query strings and card contents. Saving a personal rule does not submit it for community use. See [Contributing](CONTRIBUTING.md) to propose a rule for a future release.

## ReclaimList

**Optional EasyList markers** — In **Dashboard → Placement rules**, check **Add EasyList ad markers** and save. After the first download, open **Tampermonkey → Reclaim → Preview → Sync now** to load them immediately. Reload the dashboard to see the last successful check and rule counts.

The server checks daily, keeps the last working set on failure, and retries failed downloads hourly. The browser receives a filtered index with its card sync and matches locally. No page URL is needed. Reclaim cannot see uBlock’s internal decisions. Disabling this option clears imported rules on the next successful sync. No additional browser permissions are needed.

Only simple ad-related class and ID selectors are eligible. Rules from [the EasyList authors](https://easylist.to/) are filtered, deduplicated and grouped by domain under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). They remain separate from the MIT-licensed code.

[Placement rules](rules/README.md) use a small subset of EasyList cosmetic syntax. Reclaim bundles them with the userscript and checks them in the browser. Your server needs no extra service or settings. Keep your ad blocker enabled.

| Tested placement | Coverage |
| --- | --- |
| Yahoo homepage | Desktop banner, 300 × 600 sidebar and feed image placeholders. Tests cover late-loading images, stories and ads. |
| Reddit desktop feed | Simulated sponsored posts with images and video, scrolling, pause and restoration. Replacement is visual. Keep your network blocker enabled. |
| Common ad containers | Simulated empty, occupied and dynamically added slots. Individual websites may vary. |

[Report a missed slot or contribute a rule](CONTRIBUTING.md). A website fix can often be a single line in [websites.txt](rules/websites.txt).

## Self-hosting

### Docker Compose

On a Linux Docker host with a stable LAN address, use the project root containing `compose.yaml`. Reserve ports 8443 and 8080 and restrict them to your trusted LAN. Devices on the allowed subnet can claim the first admin account and read shared cards.

```sh
docker compose up -d --build --wait
docker compose logs dashboard
```

Verify the printed certificate fingerprint, open the HTTPS dashboard and create your account promptly. The three services use persistent named volumes. See [Docker setup, backups and upgrades](docker/README.md) for alternate networks, local-only testing and prebuilt images.

### Proxmox LXC

Run Reclaim’s [standalone installer](proxmox/README.md) as root in your **Proxmox node shell** on an amd64 host with DHCP and a trusted private LAN. Review the [script](proxmox/reclaim-lxc.sh) before running it.

```sh
curl -fsSL https://raw.githubusercontent.com/alwalt/Reclaim/main/proxmox/reclaim-lxc.sh -o /root/reclaim-lxc.sh && bash /root/reclaim-lxc.sh
```

The installer confirms its plan before creating an unprivileged Debian 13 container with start on boot enabled. It verifies the latest release archive and runs the Debian installer inside the guest. Open the printed dashboard address and claim the administrator account immediately. Anyone on the allowed subnet can claim it first and read shared cards.

For an existing guest, follow the [update instructions](proxmox/README.md#update-a-guest). Running the creation command again creates a separate container.

### Quick install on Debian 13

Use a dedicated Debian 13 server or LXC with systemd and a stable private IPv4 address. Download the project directly on that server and run this from the project directory as an administrator (omit `sudo` as root).

```sh
sudo bash install.sh
```

Use this shortcut only on a trusted LAN. **Anyone on the detected subnet can create the first account until you claim it.** The same subnet can read the shared display feed. For a setup code, separate networks or custom ports, see [Advanced setup](#advanced-setup) before installing.

The installer installs missing Debian packages, detects the LAN, builds locally and starts Reclaim. Automatic detection expects one default route and one private IPv4 address on that interface with a /24 through /30 prefix. For other layouts, supply `sudo bash install.sh --config /absolute/path/to/config.yaml`. Rerunning the installer uses the existing deployment settings. Back up the library and credentials before upgrading.

Open the printed HTTPS dashboard address, verify the certificate and create the administrator account right away. The first browser suggests the schedule time zone. Choose your cards, optionally configure weather and Readwise, then install the browser script. See [Browser setup](#browser-setup) for certificate and account details.

Under **Refresh schedule**, the saved time zone controls Readwise imports and the learning day for everyone. A new installation uses UTC until setup is saved. Weather uses the selected city’s time zone independently.

### Upgrading

For an existing Debian 13 installation on the same server, use the [latest release](https://github.com/alwalt/Reclaim/releases/latest). Plan for a short interruption while services restart.

1. Take a consistent backup of your server or container. Include the database directory and its hidden `.integrations/` folder, `/etc/reclaim`, `/opt/reclaim/deployment.json`, `/var/lib/reclaim-network` and any private YAML file. Keep these backups private.
2. Download the named tar.gz or ZIP archive and `SHA256SUMS`. Compare the output of `sha256sum` for your archive with the corresponding line in that file.
3. Extract into a fresh directory. From the top level of the extracted project, run `sudo bash install.sh` (omit sudo as root). With no arguments the installer reuses `/opt/reclaim/deployment.json`.
4. Check `systemctl is-active reclaim reclaim-weather-public`. Sign in and verify your library, profile settings and integrations.
5. Open **Browser installation** and update the existing script in each Tampermonkey profile. Reload an article and check **This site**.

### Advanced setup

On a build machine with Python 3.11+ and time zone data, run these commands from the checkout.

```sh
python3 -m pip install -r requirements-build.txt
python3 configure.py --wizard
```

Enter the Linux server’s stable IPv4 address, certificate hostname, ports and trusted networks. Check the suggested networks carefully. Loopback works only for browsers on the server. After confirmation, the wizard creates a private `~/.config/reclaim/config.yaml` and builds `dist/`. It refuses to overwrite existing settings. Use `--config /path/to/new.yaml` for another installation.

**First admin.** New configurations let the first person on an allowed admin network create the account. Complete setup immediately. If other people can reach that network, choose the one-time code in the wizard or set `server.require_setup_code: true`. Previous YAML files without this setting keep their code requirement. An existing account cannot be claimed again.

**Dashboard protocol.** HTTPS is the default. For a separate HTTP dashboard, opt in during setup or set `server.http_port: 8081` and reinstall. Choose a port different from the HTTPS and display ports. Only admin networks can use it. HTTP exposes passwords, session credentials and Readwise tokens to interception and allows modification of pages in transit. Use HTTPS for sensitive operations. Keep `http_port: null` to disable HTTP administration. The browser script, script updates, API and password recovery stay on HTTPS. Browser devices still need to trust the server certificate for installation and updates.

Continue to [Install on Linux](#install-on-linux). Weather starts off in guided builds. Enable it and choose coordinates in the dashboard.

### Manual configuration

Use Python 3.11+ with time zone data on your build machine. Run these commands from the checkout. Copy the sample only on first setup.

```sh
python3 -m pip install -r requirements-build.txt
mkdir -p ~/.config/reclaim
chmod 700 ~/.config/reclaim
cp -n config.example.yaml ~/.config/reclaim/config.yaml
chmod 600 ~/.config/reclaim/config.yaml
```

Edit [the example settings](config.example.yaml) in your private copy. The defaults bind only to loopback, use New York weather and leave Readwise disabled.

| Section | What to choose |
| --- | --- |
| server | A stable private IPv4 address assigned to the server, a certificate hostname, and two different ports above 1023. Use the IP address in browser URLs. |
| network | `admin_subnets` for the dashboard and API. `allowed_subnets` for display feeds and script downloads. Include your browser network in both if you need both. |
| location | City label, coordinates and IANA time zone for weather and daily schedules. |
| weather | Enable server weather and choose `fahrenheit` or `celsius` and wind units of `mph`, `kmh`, `ms` or `kn`. |
| sources | Enable individual sources for collection and display. Turning a source off preserves stored entries. |
| database | SQLite file under `/var/lib/reclaim` or `/var/lib/reclaim-INSTANCE`. Changing the path starts a new library unless you migrate the database. |

```sh
python3 configure.py --check
python3 configure.py
```

Set `RECLAIM_CONFIG` to use another YAML path for the build and CLI. The ignored `dist/` directory contains a rendered userscript, systemd units, installer, runtime code, and `deployment.json`. Treat this bundle as private. Keep credentials out of YAML. The runtime reads the generated JSON. Only the build step needs PyYAML.

### Install on Linux

1. Use a dedicated systemd host with OpenSSL, iproute2, time zone data, and Python 3.11+ with FastAPI, Pydantic 2 and Uvicorn available to `/usr/bin/python3`. Check with `/usr/bin/python3 -c 'import fastapi, uvicorn, pydantic; assert pydantic.VERSION.startswith("2.")'`.
2. If you built on another machine, securely transfer the contents of `dist/` to a private staging directory. Otherwise work directly inside `dist/`. Review the generated files and run `sudo bash install.sh` there. The installer creates a service user, installs under `/opt/reclaim`, creates missing credentials in `/etc/reclaim`, and starts the services and timers. Check `systemctl status reclaim reclaim-weather-public` and `systemctl list-timers 'reclaim*'`.

### Browser setup

1. Check the dashboard address and SHA-256 certificate fingerprint in the installer terminal. Establish HTTPS trust for that address on the admin device before entering credentials. For the generated certificate, transfer only `/etc/reclaim/server.crt` through a trusted channel and verify its fingerprint. Keep the private key on the server. Renew the generated certificate within a year or supply your own trusted certificate and key.
2. Open the dashboard and choose a username (default `admin`) and a password of at least 15 characters. If you enabled the one-time code, use the code from the installer terminal. It expires in 30 minutes. To replace it before creating the account, run `sudo -u reclaim /usr/bin/python3 -B /opt/reclaim/first_run.py` in the server terminal.
3. Choose shared cards and confirm the schedule time zone, check the forecast location and units if enabled, and optionally connect Readwise. The browser step offers the generated Tampermonkey script and test page. Choose **Finish setup**. Use **Setup guide** later to revisit the steps without changing the password. Existing installations keep their current settings and sign-in flow.
4. For other browsers, use **Browser installation → Copy installation link**. Each needs Tampermonkey, network access and trusted HTTPS for the server. Open the test page and choose a profile from the Reclaim menu.

**Optional CLI and password recovery.** The wizard does not need API keys on the browser device. For password recovery, securely transfer `server.crt` and `admin.key` from `/etc/reclaim` to the admin machine’s `~/.config/reclaim/` with mode 600. Use the same configuration as the server and run `python3 reclaim.py dashboard` in a private terminal. Open the one-time link within 90 seconds to set or reset the password. Keep the link private. Only copy `reader.key` if using reader CLI commands.

After editing YAML, rebuild and reinstall the bundle. Back up SQLite and credentials before upgrading. A server IP change requires a matching certificate. Reinstall the script if the update URL changes or you regenerate the same version with different settings.

### System health and updates

Open **System** in the signed-in dashboard. The sidebar count includes warnings, errors and available updates. Checks run on sign-in, when you open System, and every five minutes while the dashboard is visible. **Refresh status** reads local data without changing your settings or contacting providers.

- **Dashboard** shows the current web process uptime. **Database** reports whether Reclaim can read the library. **Browser feed** checks the local listening port and published card snapshot. It cannot verify individual browser connections.
- Readwise, learning cards and weather use saved sync results and refresh schedules. Disabled sources and disconnected accounts do not trigger alerts. Retry a failed Readwise import in **Integrations**.
- A certificate warning appears within 30 days of expiration. Storage warnings use 5% of the library volume, with the threshold between 500 MiB and 5 GiB. Less than 100 MiB free triggers an error.
- The daily content job requests the latest public Reclaim release from GitHub at most once every 24 hours. It sends no library contents, browser history or integration tokens. A failed request keeps the last known release. The **System** panel compares the server and the userscript offered for download with the latest stable release. Development images can show the next planned version. Check the Reclaim menu in Tampermonkey for the version actually running in your browser.

All notifications stay inside the dashboard. Reclaim never installs an update automatically. Use the instructions for your installation method and back up first.

### Network and DHCP

For a stable browser connection, start with a local DNS name such as `reclaim.home.arpa`. Point it at the server, include it on the HTTPS certificate and save it under **Network → Local DNS hostname** before installing the userscript. If you use an IP directly, reserve it on the router.

**Recover after a move**. With the default wildcard listener, Reclaim can serve the new address within the allowed network. The dashboard flags an address change or missing certificate name. Native upgrades and Docker restarts can follow one unambiguous replacement address in the original admin subnet. They preserve the certificate and network restrictions. For multiple candidates or a different subnet, review the deployment configuration and permitted networks manually.

For Debian and Proxmox, use the source checkout on the server. The following command updates the deployment, sets the advertised name, adjusts a fixed bind address, and replaces the self-signed certificate. The old key and certificate stay in a private backup under `/etc/reclaim/`. Replace the example name with your own DNS name or use `ip` to advertise the current address.

```sh
sudo bash install.sh --repair-network reclaim.home.arpa --renew-certificate
```

Omit `--renew-certificate` to keep a matching or externally managed certificate. Verify the new fingerprint and trust the public certificate on admin devices before signing in. Update any separate YAML used for future builds. See [Docker recovery](docker/README.md#network-repair) for Compose installations.


On the HTTPS dashboard, select **Network** in the sidebar. The dashboard shows the detected server IP and the feed URL. For a LAN installation the default bind address is `*` (all IPv4 interfaces). The original loopback example stays local. The installation’s admin and display ranges still apply. Enter narrower comma-separated CIDRs if needed. Leave the optional HTTP dashboard port in the installation configuration.

The dashboard checks that the name resolves to the server. DNS records are managed on your network. Only the explicit renewal command replaces a certificate.

**Save network settings** restarts the web services and ends active sessions. Reopen the dashboard at the link shown. Changing ports also affects external clients and CLI configurations. If you lose access, move `/var/lib/reclaim-network/settings.json` to a backup location as root and restart the web services to restore installed defaults. Keep a copy of that file when backing up the server. Remove old overrides before changing the installation network ranges.

If the Tampermonkey popup is unavailable, press **Ctrl + Shift + Y** outside a text field on a page where Reclaim is running. If the script never started, check extension permissions and reload.

**Reconnect a browser** using **Tampermonkey → Reclaim → Server**. Paste the feed URL, such as `http://reclaim.home.arpa:8080`, then choose **Test connection** and **Save server**. Approve only your own host if Tampermonkey asks. Switching clears cached content and selects All shared. A feed port change alone needs no reinstall. If the saved host or HTTPS dashboard port changes, verify the new dashboard shown under **Script updates** and choose **Install updated script**. Confirm the installation in Tampermonkey to update its automatic download address. Older servers may require opening the HTTPS dashboard manually.

### Privacy and access

Readwise and weather settings saved in the dashboard override the initial YAML defaults and persist across upgrades. Reclaim stores the Readwise token in a plaintext file with mode 600 in `.integrations/` beside the database. Protect backups of this directory. When migrating legacy credentials, the native installer keeps a root-only rollback copy at `/etc/reclaim/readwise.key.pre-v09`. Retire that copy after verifying the migration.

- The display feed uses unauthenticated HTTP. Anyone who can reach it from an allowed network can read the rotating highlights, including future selections. Keep it on a trusted network and avoid publishing it to the internet.
- The userscript matches ordinary HTTP and HTTPS pages and skips embedded frames. Cards can appear on any enabled site. Exclude sensitive domains and keep confidential material out of the card collection.
- Browsers can cache learning cards and highlights for up to 48 hours.
- Keep API keys, TLS private keys, personal exports, databases, and backups out of version control.

## Repository layout

Start with `install.sh` for a server install or [the offline demo](demo/index.html) for a preview. The installer builds a private bundle using `configure.py`. The second installer inside `server/` runs automatically from that bundle.

| Directory | Contents |
| --- | --- |
| [browser](browser/) | Tampermonkey template. Install the generated copy from your dashboard. |
| [docker](docker/) | Compose service startup, network selection, volume backups and updates. |
| [proxmox](proxmox/) | Standalone LXC creation and release updates from a Proxmox node. |
| [rules](rules/) | Generic selectors, site rules and exceptions for ReclaimList. |
| [demo](demo/) | Standalone sample page with fictional data. |
| [server](server/) | Dashboard, API, content jobs and live preview. [systemd](server/systemd/) contains the Linux services, timers and file watchers. |
| [tools](tools/) | Offline demo builder, weather preview helper and optional Readwise diagnostic. |
| [tests](tests/) | Browser and Python tests. |

The optional `reclaim.py` command-line client is at the top level. Run `python3 -m tools.readwise_trial --check` from the project root for a Readwise and server connection check.

## Development

Run the server tests from the repository root in a Python environment with the build requirements, FastAPI, Pydantic 2, and HTTPX installed.

```sh
PYTHONPATH=server python3 -m unittest discover -s tests/python
```

The browser tests use Node.js and jsdom. With jsdom available, run the following from the same directory.

```sh
node tests/browser/browser.cjs
node tests/browser/sites.cjs
node tests/browser/settings.cjs
node tests/browser/login.cjs
node tests/browser/guide.cjs
```

After changing a card renderer, run `python3 -m tools.build_preview` to regenerate the offline demo.

## Data sources

- [Readwise](https://readwise.io/) supplies highlights from a connected library.
- [Wikipedia](https://en.wikipedia.org/) and [Wiktionary](https://en.wiktionary.org/) contributors provide learning content. Cards link to their sources and the [CC BY-SA 4.0 license](https://creativecommons.org/licenses/by-sa/4.0/). Excerpts may be shortened.
- [Open-Meteo](https://open-meteo.com/en/docs) supplies forecasts and [CAMS air quality data](https://open-meteo.com/en/docs/air-quality-api).

## Support Reclaim

Reclaim is free and open source. If you enjoy using it, you can [buy me a coffee](https://buymeacoffee.com/alwalt) to help fund new features and bug fixes.

## License

Reclaim’s code is available under the [MIT License](LICENSE). Imported highlights, articles, forecasts and other third-party content retain their respective rights and terms.
