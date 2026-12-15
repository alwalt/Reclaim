# Contributing to Reclaim

## Report a placement problem

In **This site → Inspect placement**, click the affected area and select **Report website**. Review the local preview, choose **Copy report**, then **Open GitHub**. Paste only the details you want to share. Reclaim leaves the issue form unfilled. You can also open a [website placement issue](https://github.com/alwalt/Reclaim/issues/new?template=website.md). Include a public page, browser, extension version, ad blocker and placement mode. Check **Reclaim → This site** for placement details. Crop screenshots and remove account details, personal cards, tokens and private network addresses.

## Add a rule

1. Check [ReclaimList](rules/README.md) for an existing match. Prefer a domain-specific rule when only one site needs it.
2. Edit the appropriate text file. Describe the empty slot and what happens when content appears. Use a minimal, sanitized HTML example for tricky layouts.
3. Run the checks below or let GitHub run them on your pull request. For changes to the engine, include a regression test in `tests/browser/sites.cjs` with both a match and a case that must be skipped.
4. Open a pull request against main. Keep generated userscripts, personal configuration and full website captures out of the repository.

## Standalone Chrome build

Follow the [build and test instructions](extension/README.md#build-and-test) to verify the packaged extension.

## Local placement checks

Use Python 3.11+ and Node.js 22 from the repository root. A running server is optional.

```sh
python3 -m pip install -r requirements-build.txt
npm install --no-save --package-lock=false --ignore-scripts jsdom@20.0.3
python3 -m unittest discover -s tests/python -p test_rules.py
node tests/browser/sites.cjs
node tests/browser/shuffle.cjs
```

The browser tests use a script generated from the example configuration and simulated pages. For a visual check, use a test installation, update the script from **Browser installation**, and reload the affected page. Confirm the card fits, navigation stays accessible, and live content remains visible.

See [Development](README.md#development) for the full test suite.

## Release process

Set the next numeric version in [VERSION](VERSION) and add a matching first heading in CHANGELOG.md using the existing format. Treat that heading as planned until the tag is published. Never reuse a published version for changed code.

Record user-visible changes under the upcoming release in CHANGELOG.md as they land. Group features under **Added**, behavior changes under **Changed**, and resolved bugs under **Fixed**. For fixes, describe the symptom, link the issue if available and include a regression test. Omit empty sections. Document migration steps under **Upgrade notes**. GitHub Actions copies the first release section into the public release notes and includes the changelog in both source archives.

Pull requests run the server, browser, Proxmox and Compose checks. A passing push to main also publishes the edge image. To publish a stable build, tag the reviewed main commit with `v` followed by the contents of VERSION and push that tag. The workflow rejects mismatches before publication. It verifies both archives, pushes the versioned image, creates the GitHub release with checksums and then updates the latest image. Check both destinations after publication because the registry and GitHub Releases are separate services.

Development builds can share the upcoming script version. Reinstall from Browser installation to pick up same-version edits. Stable users can enable Tampermonkey update checks after installing from their own server.
