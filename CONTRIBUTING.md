# Contributing to Reclaim

## Report a placement problem

In **This site → Inspect placement**, click the affected area and select **Report website**. Review the preview before opening the GitHub draft. You can also open a [website placement issue](https://github.com/alwalt/Reclaim/issues/new?template=website.md). Include a public page, browser, userscript version, ad blocker and placement mode. Check **Reclaim → This site** for placement details. Crop screenshots and remove account details, personal cards, tokens and private network addresses.

## Add a rule

1. Check [ReclaimList](rules/README.md) for an existing match. Prefer a domain-specific rule when only one site needs it.
2. Edit the appropriate text file. Describe the empty slot and what happens when content appears. Use a minimal, sanitized HTML example for tricky layouts.
3. Run the checks below or let GitHub run them on your pull request. For changes to the engine, include a regression test in `tests/browser/sites.cjs` with both a match and a case that must be skipped.
4. Open a pull request against main. Keep generated userscripts, personal configuration and full website captures out of the repository.

## Local placement checks

Use Python 3.11+ and Node.js 22 from the repository root. A running server is optional.

```sh
python3 -m pip install -r requirements-build.txt
npm install --no-save --package-lock=false --ignore-scripts jsdom@20.0.3
python3 -m unittest discover -s tests/python -p test_rules.py
node tests/browser/sites.cjs
```

The browser tests use a script generated from the example configuration and simulated pages. For a visual check, use a test installation, update the script from **Browser installation**, and reload the affected page. Confirm the card fits, navigation stays accessible, and live content remains visible.

See [Development](README.md#development) for the full test suite.
