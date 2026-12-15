# Changelog

## 0.99.2 · Browser alpha

- Build Chrome and Firefox desktop extensions with the same version number. Firefox requires version 142 or later.
- Preview and copy placement reports locally. Opening GitHub no longer includes the site name or diagnostics in the URL.
- Include a privacy policy in both packages and link to it from the Library.

## Standalone browser alpha 1

- Recognize Yahoo’s sponsored feed rows and multi-slot sidebar. Omit the Chrome-only version name from Firefox packages.
- Keep cards in place when verified Yahoo ads and Google ad frames load late in Restore mode. Fill mode continues to skip occupied placements.
- Enable daily EasyList placement markers by default in new profiles and preserve existing preferences.
- Include third-party notices in the Chrome ZIP and show data credits in the library and on cards.
- Run Reclaim locally in Chrome with offline cards and optional Readwise, weather, Wikipedia, history, vocabulary and EasyList refreshes.
- Manage sources in the extension library. Each Chrome profile has independent settings and shuffle progress.
- Find the self-hosted edition on the [legacy branch](https://github.com/alwalt/Reclaim/tree/legacy).

## v0.20.3 · Instant display settings and network recovery

This release includes all changes since v0.19.0. Update the Tampermonkey script from **Browser installation** to get the new controls. Browsers without a saved placement choice now restore hidden spaces. Existing choices are preserved.

### Also included

- Open Reclaim with **Ctrl + Shift + Y** and check live placement status on the preview page.
- Follow a DHCP address change when there is one eligible address on the original admin network. The dashboard flags certificate mismatches. [Network recovery instructions](https://github.com/alwalt/Reclaim/blob/v0.20.3/README.md#network-and-dhcp) cover hostname changes and optional certificate renewal.

### Fixed

- Include the network repair helper in the Docker build. The v0.20.2 build stopped before publication.

### Changed

- Apply browser placement, layout, theme, page limit and cycling immediately across tabs. Save domain exclusions separately.
- Show site exceptions beside the browser default and let users clear them in place.

## v0.20.1 · Clearer site controls and preview

### Changed

- Show the active placement mode with three choices. A separate reset button appears for site exceptions.

### Fixed

- Direct preview links to the configured feed hostname and show placement status and troubleshooting steps.

## v0.20.0 · Network recovery and browser shortcut

### Added

- Show changed server addresses and HTTPS name warnings in the dashboard. Repair local DNS or IP settings from the server with optional certificate renewal.
- Open Reclaim with Ctrl + Shift + Y when the extension popup is unavailable.

### Fixed

- Follow an unambiguous DHCP change within the original admin network during upgrades and Docker startup. Keep existing trust and network restrictions.
- Rescan restored browser pages without duplicating cards.

## v0.19.1 · Restore by default

### Changed

- Browsers without a saved placement choice now use Restore hidden spaces. Saved browser choices and site exceptions still apply.
- The site menu shows the full name of the browser default.

## v0.19.0 · Placement controls and EasyList

### Added

- Choose Off, Fill or Restore for your browser and override it on individual sites. Pause across tabs for 15 minutes, an hour, until tomorrow, or until you resume.
- Optionally use a restricted subset of EasyList ad markers with the existing placement checks.

### Changed

- Use Restore to replace sponsored Reddit posts. Fill leaves them alone. Existing Restore and paused site preferences carry over.

### Fixed

- Restore mode now inserts a card beside a verified Reddit ad hidden by a blocker when the feed is visible and wide enough. Fill mode skips hidden ads. Switching modes or pausing leaves the blocker’s styling intact.

## v0.18.0 · Readwise Shuffle and Reddit feed cards

### Added

- Choose **Shuffle full library** under **Quotes & learning**. Reclaim fetches 20 highlights at a time and keeps progress in this browser. Scheduled batches remain the default.
- Count a highlight as seen after three consecutive seconds with at least half the card in view in a focused tab, or when you click Next. Check progress or reshuffle from Preview.
- Show a compact card in place of a verified sponsored Reddit feed post. Pausing Reclaim restores the post.

### Upgrade notes

Update both the server and userscript for Shuffle. Only enable it on a trusted display network. Anyone with feed access can page through all active Readwise highlights. Older scripts continue to receive the scheduled batch.

## v0.17.0 · Docker Compose and system health

- Fill empty New York Times top ad slots and withdraw the card if an ad loads.
- Run Reclaim with Docker Compose or use the existing Debian and Proxmox installers.
- Check system health, installation method, server and userscript versions, and the latest stable release in the dashboard.
- Use one version for the API, browser script, server, release archives and published Docker image. The browser menu flags newer scripts offered by the connected server.

## v0.16.1 · ReclaimList & Placement Inspector

Reclaim now lets you inspect a space on a webpage, see why a card did or didn’t fit, and try a placement rule before saving it.

- Open **Tampermonkey → Reclaim → This site → Inspect placement**. Click a region to see its dimensions and matching rule. Press Esc to exit.
- Use **My rules** to preview, edit, disable, import or export personal rules. They stay in your browser profile. **Report website** lets you review a draft before sharing it on GitHub.
- ReclaimList bundles community placement rules, including Yahoo homepage banners, sidebar slots and feed image placeholders. The browser checks for occupied spaces and withdraws cards when content loads.
- Switch between Dashboard, Browser installation and Integrations in the new sidebar. Unsaved dashboard edits stay in place while you switch views.
- Word of the Day cards lead with the word and put the definition underneath. The offline demo includes the new layout.

### Install or upgrade

Download **Reclaim-0.16.1.tar.gz** or **Reclaim-0.16.1.zip**. The SHA256SUMS file covers these two named archives. Open `demo/index.html` for an offline preview.

For a new installation, follow the [Debian 13 setup guide](https://github.com/alwalt/Reclaim/blob/v0.16.1/README.md#self-hosting). Use a trusted network and create the administrator account promptly. Anyone with access to the display feed can read the cards it serves.

To upgrade from v0.15.2 on the same server, back up your library and configuration first. Extract the archive into a fresh directory and run `sudo bash install.sh` from its top level. The installer reuses the existing deployment settings and restarts Reclaim. Check the [upgrade instructions](https://github.com/alwalt/Reclaim/blob/v0.16.1/README.md#upgrading) for backup locations and checks.

Open **Browser installation** in your dashboard and update the Tampermonkey script in each browser profile to **v0.16.1**. The installer generates the script for your server. The old Mac launcher has been removed. Use the browser dashboard or the optional Python CLI.

## v0.15.2 · First public release

Reclaim turns empty ad slots into short reading breaks. This release includes the Debian 13 installer, the self-hosted dashboard and the Tampermonkey v0.13.0 template.

- Choose shared cards from Readwise, history, Wikipedia, vocabulary and weather.
- Set refresh times, search for a forecast location and create browser profiles.
- Test a new feed address and see when the userscript needs a new update URL.

Download the source archive and follow the [installation guide](README.md#self-hosting). The dashboard generates a userscript for your server. Only install on a trusted network. Anyone with access to the display feed can read the cards it serves.

This release starts a new Git history. If you cloned an earlier development snapshot, save your private configuration and local changes, then clone into a new directory. Existing servers do not need to be reinstalled for this release.
