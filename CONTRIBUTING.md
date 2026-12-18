# Contributing to Reclaim

## Report a placement problem

In **This site → Inspect placement**, click the affected area and select **Report website**. Review the local preview, choose **Copy report**, then **Open GitHub**. Paste only the details you want to share. Reclaim leaves the issue form unfilled. You can also open a [website placement issue](https://github.com/alwalt/Reclaim/issues/new?template=website.md). Include a public page, browser, extension version, ad blocker and placement mode. Check **Reclaim → This site** for placement details. Crop screenshots and remove account details, personal cards, tokens and private network addresses.

## Add a rule

1. Check [ReclaimList](rules/README.md) for an existing match. Prefer a domain-specific rule when only one site needs it.
2. Edit the appropriate text file. Describe the empty slot and what happens when content appears. Use a minimal, sanitized HTML example for tricky layouts.
3. Run the checks below or let GitHub run them on your pull request. For changes to the engine, include a regression test in `tests/extension/sites.cjs` with both a match and a case that must be skipped.
4. Open a pull request against main. Keep generated packages, personal configuration and full website captures out of the repository.

## Build and test

From the repository root with Python 3.12 and Node 22, in a virtual environment, run

```sh
python3 -m pip install -r extension/requirements.txt
npm ci --prefix extension --ignore-scripts
python3 -m unittest discover -s tests/python
python3 -m tools.build_extension
npm install --no-save --no-package-lock jsdom@20.0.3 fake-indexeddb@6.2.4
node tests/extension/standalone.cjs
node tests/extension/sites.cjs
node tests/extension/shuffle.cjs
node tests/extension/study.cjs
python3 -m tools.build_extension --browser firefox
node tests/extension/standalone.cjs firefox
node tests/extension/sites.cjs firefox
node tests/extension/shuffle.cjs firefox
node tests/extension/study.cjs firefox
npx --yes --ignore-scripts --package web-ext@10.10.0 web-ext lint -s dist/Reclaim-Firefox --warnings-as-errors
```

The build writes an unpacked extension, ZIP and SHA-256 checksum under `dist/`. Test placement on a live page with Reclaim enabled and paused.

## Releases

Update `extension/manifest.json` and [the changelog](CHANGELOG.md). After the checks pass on main, push a matching `vX.Y.Z` tag to publish both ZIPs and checksums on GitHub. Verify both downloads and update the [manual installation links](extension/README.md). Store submissions are separate.

For Mozilla review, run `python3 -m tools.firefox_source` after building Firefox. It creates a separate source archive and verifies that it reproduces the extension ZIP.

See [Browser store submissions](docs/store-submissions.md) for dry runs and release automation.
