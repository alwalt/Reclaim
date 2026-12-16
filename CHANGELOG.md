# Changelog

## 1.3.9 (unreleased)

- Complete a Daily Review directly from a card after confirmation. The Library button remains available.

## 1.3.8 (unreleased)

- Recover missing review text from individual Readwise highlights and keep cached quotes through blank export entries. Open the original review if text remains unavailable.

## 1.3.7 (unreleased)

- Recover missing Daily Review highlights from the review itself while keeping existing progress. Review-only cards stay out of the full library and respect filters.

## 1.3.6 (unreleased)

- Prioritize unseen Daily Review highlights after reshuffling or changing filters. Show when filters or missing imports prevent completion. Mark viewed counts the final available highlight locally.

## 1.3.5 (unreleased)

- Use Previous and Next to revisit cards without advancing Readwise progress. Each placement remembers up to ten previous cards in memory.

## 1.3.4 (unreleased)

- Daily Review waits for Next and takes the first placement ahead of other sources. Reopen incomplete reviews once on upgrade because earlier versions could count cards automatically.

## 1.3.3 (unreleased)

- Editorial cards use transparent backgrounds by default. Transparency now covers headers, body text and source credits, including weather. Automatic colors follow the nearest solid page background.

## 1.3.2 (unreleased)

- Track Daily Review progress across tabs and restarts. Once all highlights have been viewed, you can mark the review complete from the Library. Daily Review first skips completed reviews after a refresh.

## 1.3.1 (unreleased)

- Choose the entire library, Daily Review only or Daily Review first. Reclaim caches the latest review selection on this device and never marks it complete in Readwise.

## 1.3.0 (unreleased)

- Filter Readwise highlights by favorite, book or article, and included or excluded tags. Existing libraries refresh once to fill in missing metadata.
- Respect Readwise rate limits across manual and scheduled refreshes and browser restarts. See when you can retry in the Library.

## 1.2.0 (unreleased)

- Choose from six local fonts independently for the header, body and footer.
- Customize the source label, Next button, text alignment, Readwise title and author, footer divider and background transparency.
- Preview reading and weather cards in Editorial, Midnight, Sepia, Forest, Minimal or Terminal.
- Choose separate light and dark colors, check contrast, adjust typography and spacing, and save named presets in this browser.

## 1.1.0

- Added temporary placement counts, skip reasons and recent events under This site → Session statistics. Reload the page to reset them.
- Removed the ad-keyword requirement for EasyList. Added attribute selectors, nested elements and limited support for `:has()`, `:not()` and `:is()`. Exceptions now apply on the domains they name.
- Restore mode can replace populated EasyList matches across sites, including X. It restores the original element when the match ends or Reclaim is paused.

## 1.0.2

- Simplified the support message in the Library.

## 1.0.1

- Add an optional Buy Me a Coffee link to the Reclaim menu and Library.

## 1.0.0

First stable release for Chrome and Firefox desktop.

- Replace ad spaces and supported sponsored posts with Readwise highlights, daily discoveries and local weather.
- Try the offline vocabulary collection without an account.
- Choose placement per site and add personal rules alongside the built-in rules and optional EasyList markers.

[Manual installation](https://github.com/alwalt/Reclaim/blob/v1.0.0/extension/README.md) · [Privacy policy](https://github.com/alwalt/Reclaim/blob/v1.0.0/PRIVACY.md)

## 0.99.4

- Explain how EasyList expands placement coverage and mark it as recommended. Saved preferences stay unchanged.
- Include the Chrome Web Store Limited Use statement in the public and bundled privacy policies.

## 0.99.3 · Browser alpha

- Build both extensions and the Firefox review archive directly from the browser code, preview and placement rules.
- Run placement, reporting and reading progress tests against both packaged extensions.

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
