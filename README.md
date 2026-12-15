# Reclaim for Chrome and Firefox

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=flat&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/alwalt)

Reclaim turns ad spaces into reading breaks. See your Readwise highlights, a word of the day, history, Wikipedia articles and local weather while you browse. The standalone browser extension works alongside your ad blocker and keeps a library on this device for offline use.

![The same Reddit feed before and after Reclaim replaces a sponsored post with a sample Readwise highlight from Walden](docs/screenshots/reddit-comparison.png)

## Try Firefox desktop

A Firefox 142+ test build shares the Chrome library and placement code. Follow the [temporary installation instructions](extension/README.md#firefox-desktop). Each browser keeps its own data.

## Install the Chrome alpha

1. Sign in to GitHub and open the [Chrome builds](https://github.com/alwalt/Reclaim/actions/workflows/standalone.yml?query=branch%3Amain). Choose a successful run on `main` and download **reclaim-chrome-alpha** under **Artifacts**. You can also [build from source](extension/README.md#build-and-test).
2. Extract the download, then unzip the enclosed `Reclaim-Chrome-*.zip` into a permanent folder.
3. If you already use Reclaim in Tampermonkey, disable that userscript in this browser. Leave your ad blocker running.
4. Open `chrome://extensions`, enable **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`.
5. Choose **Preview cards** to try the offline starter collection. Connect your preferred sources in **Library**, then reload open tabs.

This developer build requires manual updates. Each Chrome profile keeps its own settings and highlights. Existing server data stays on your server. See the [extension guide](extension/README.md) for permissions, storage, updates and troubleshooting.

## Your library

Choose which sources appear and how often you see them. The Firefox preview below uses sample data.

![Reclaim Library with Readwise highlights enabled, daily discoveries and card rotation settings](docs/screenshots/library.png)

## Browser controls

Pin Reclaim and click its icon to inspect a placement, change how cards look, pause a site or add a rule. Reclaim uses [community placement rules](rules/README.md) and downloads EasyList rules daily by default. To use only built-in and personal rules, uncheck **Add EasyList rules** in **Library → Placement rules** and save. See the [roadmap](ROADMAP.md) for proposed Readwise improvements or [contribute to Reclaim](CONTRIBUTING.md).

## Self-hosted edition

The [legacy branch](https://github.com/alwalt/Reclaim/tree/legacy) preserves the v0.20.3 server, Tampermonkey script, Docker and Proxmox instructions. The standalone build still shares rendering and placement code with that edition. Running the extension requires no server.

## Data sources and licenses

Read the [privacy policy](PRIVACY.md) for details about local storage, provider requests and reporting placement problems.

Reclaim optionally adapts [EasyList](https://easylist.to/easylist/easylist.txt) by [The EasyList authors](https://easylist.to/). It extracts ad-related class and ID selectors, skips exceptions, removes duplicates and groups markers by domain locally. The adapted markers remain under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

[Third-party notices](THIRD_PARTY_NOTICES.md) cover EasyList, Wikipedia, Wiktionary, Open-Meteo, CAMS, GeoNames and Readwise. The free weather API and personal Readwise integration are for non-commercial use.
