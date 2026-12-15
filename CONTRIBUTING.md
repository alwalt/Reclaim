# Contributing to Reclaim

## Report a placement problem

In **This site → Inspect placement**, click the affected area and select **Report website**. Review the local preview, choose **Copy report**, then **Open GitHub**. Paste only the details you want to share. Reclaim leaves the issue form unfilled. You can also open a [website placement issue](https://github.com/alwalt/Reclaim/issues/new?template=website.md). Include a public page, browser, extension version, ad blocker and placement mode. Check **Reclaim → This site** for placement details. Crop screenshots and remove account details, personal cards, tokens and private network addresses.

## Add a rule

1. Check [ReclaimList](rules/README.md) for an existing match. Prefer a domain-specific rule when only one site needs it.
2. Edit the appropriate text file. Describe the empty slot and what happens when content appears. Use a minimal, sanitized HTML example for tricky layouts.
3. Run the checks below or let GitHub run them on your pull request. For changes to the engine, include a regression test in `tests/extension/sites.cjs` with both a match and a case that must be skipped.
4. Open a pull request against main. Keep generated packages, personal configuration and full website captures out of the repository.

## Development

Follow the [build and test guide](extension/README.md#build-and-test) to test both browsers. Edit the placement engine in `extension/client.js` and the list validator in `tools/placement_rules.py`. Rebuild after changes. Check the affected page with placement enabled and paused, and verify nearby links and controls remain usable.

## Releases

Set the version in `extension/manifest.json` and record user-visible changes in [the changelog](CHANGELOG.md). For fixes, include a regression test and link the issue when available. Follow the [release instructions](extension/README.md#packaging-and-releases) after the checks pass. Never reuse a published version for changed code.
