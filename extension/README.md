# Reclaim for Chrome and Firefox · standalone alpha

This edition runs in one browser profile. It uses the existing Reclaim placement rules and card renderer. It needs no Proxmox container, dashboard login, local DNS entry or Tampermonkey script.

## Firefox desktop

Use Firefox 142 or newer. Each profile has its own library. Chrome settings and tokens stay in Chrome.

1. Open `about:debugging#/runtime/this-firefox` and select **Load Temporary Add-on**.
2. Select `dist/Reclaim-Firefox/manifest.json` from the unpacked build or choose the Firefox ZIP directly.
3. Open Reclaim’s options and choose **Preview cards** to check the three sample slots. Reload open websites and use Reclaim in the Extensions menu for placement controls.
4. Readwise and weather are optional. Firefox requests permission to send your token to Readwise or the chosen city and coordinates to Open-Meteo when enabling those features.

Firefox removes temporary add-ons when it restarts. Use a test profile and treat temporary data as disposable. See [Mozilla’s temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

## Chrome

1. Use a separate Chrome profile, or turn off just **Reclaim** in Tampermonkey for this test. Leave your ad blocker enabled.
2. Unzip the Chrome build into a permanent folder. If building from source, use `dist/Reclaim` directly.
3. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
4. Open the preview from the options page. The three sample spaces should fill with starter vocabulary cards, even offline.
5. Choose sources and save. Grant access to the providers you want. For Readwise, use your [personal access token](https://readwise.io/access_token) in the extension options. For weather, search for a city, choose a result and set the units.
6. Reload existing website tabs. Pin Reclaim and click it on a page to inspect placement, pause the site or edit rules. **Library** opens the options page. You can also try Ctrl + Shift + Y on a webpage.

For updates, replace the build in the same folder, click **Reload** on the extension and refresh open tabs. To return to the server edition, disable the extension, re-enable the Reclaim userscript and refresh your tabs.

## What stays local

See the [privacy policy](../PRIVACY.md) for details about provider requests and optional reports.

- Each browser profile has its own library, placement settings and shuffle progress. This alpha does not import server settings, sync across devices or offer named server profiles.
- The extension can run on HTTP and HTTPS pages to find placements. Highlights can appear on sites you visit. Use site controls to exclude sensitive sites. Keep private content out of the library if it should never appear on a webpage.
- The worker stores your Readwise token and highlights in extension IndexedDB without extra encryption. The token goes only to Readwise. **Disconnect** deletes the local token and imported library. Never put a token in the source or ZIP.
- Starter cards work offline. New profiles download EasyList from easylist.to on first use and daily thereafter. The extension requests access to that host at installation. Saved choices take priority. To stop downloads and matching, clear **Add EasyList rules** in **Placement rules** and save. Existing cached rules may remain on disk. Enabled sources contact their providers directly. City searches send the search text to Open-Meteo. Forecasts use the selected coordinates. EasyList supplies a limited set of placement rules, matched locally.
- While the browser runs, Reclaim checks for updates every five minutes. Readwise and EasyList refresh daily, calendar sources refresh on a new local day and weather refreshes every 30 minutes. Offline, cached cards may reflect an earlier day. Forecasts expire after 24 hours. Reconnect and use **Refresh now** for an immediate retry.
- The preview leaves shuffle progress alone. Regular browsing draws from shuffled batches of 20 highlights. A new import may reset the shuffle when the set of highlights changes.

## Build and test

From the repository root with Python 3.12 and Node 22, in a virtual environment, run

```sh
python3 -m pip install -r extension/requirements.txt
python3 -m tools.build_extension
npm install --no-save --no-package-lock jsdom@20.0.3 fake-indexeddb@6.2.4
node tests/extension/standalone.cjs
python3 -m tools.build_extension --browser firefox
node tests/extension/standalone.cjs firefox
npx --yes --ignore-scripts --package web-ext@10.10.0 web-ext lint -s dist/Reclaim-Firefox --warnings-as-errors
```

The build writes an unpacked extension, ZIP and SHA-256 checksum under `dist/`. The test runs the packaged files with simulated browser APIs, DOM, storage and Readwise responses. Before promotion, check permission prompts in Chrome, a real Readwise import, offline startup, and placement on Reddit, Yahoo and NYTimes with uBO Lite enabled. This is a developer build with no store distribution or automatic updates.

## Packaging and releases

[Browser builds](https://github.com/alwalt/Reclaim/actions/workflows/standalone.yml) creates separate Chrome and Firefox artifacts. Each contains an extension ZIP and its SHA-256 checksum. The Firefox job also prepares **firefox-review-source** for Mozilla. Download the browser and reviewer artifacts from the same run and extract the outer GitHub archives before uploading the inner ZIPs.

To generate the reviewer ZIP locally after building Firefox, run `python -m tools.firefox_source`. This packages the build inputs, dependency versions and instructions. It rebuilds Firefox from the extracted sources and fails if the ZIP differs. Use the source ZIP in Mozilla’s source field and the regular Firefox ZIP in the add-on field.

### Publish a GitHub release

1. Update `version` in `extension/manifest.json` and record the changes in the changelog. Merge and check the build on main.
2. From a clean, up-to-date main checkout, create and push a matching tag. For example, run `git tag v0.99.2` and `git push origin v0.99.2` for version 0.99.2.
3. Check the tag run. A mismatched version or failed test blocks publication. After verification, GitHub publishes one release with both browser ZIPs and checksums. Versions starting with 0 are marked as pre-releases. The Firefox ZIP is unsigned and intended for temporary installation or submission to Mozilla.

Regular pushes to main and manual workflow runs only build and test. Browser store submissions remain separate.

## Attribution

See [third-party notices](../THIRD_PARTY_NOTICES.md) for the optional data sources, how Reclaim adapts them and their licenses. The ZIP includes a copy alongside the MIT license.
