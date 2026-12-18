# Changelog

## 1.4.2

- Updated the Chrome and Firefox extension summary to highlight Anki flashcards and Readwise highlights.
- Added a Spanish flashcard example to the README and included the Firefox reviewer source ZIP with the release downloads.

## 1.4.1

- Skip hidden ad placements that would squeeze neighboring content in horizontal rows, including YouTube search results.

## 1.4.0

### Study Anki decks while browsing

Open **Library → Anki decks** to import an `.apkg` file. Study offline in the Library or turn on **Study while browsing**. Reviews stay in this browser profile and do not sync back to Anki.

- Import multiple decks, preview skipped cards and update matching cards without losing progress. Reclaim supports text cards and some diagrams. Audio and cloze deletions are skipped.
- Choose **Once per page**, **Every N placements** or **Mixed**. In Mixed mode, adjust Anki’s share under **Cards & rules → Card mix**.
- Set daily limits, retention targets, deck order and independent countdowns. Only grading an answer changes its FSRS schedule. See daily ratings and study time by deck.

### Library and display

- Navigate sources from the sidebar and pause them without losing settings. Save all deck preferences from one fixed footer.
- Study cards respect transparency. The preview has better contrast, and weather controls take up less space.

## 1.3.10

- See a star on favorite highlights and open the original highlight in Readwise. Both footer controls are optional.
- Filter highlights by favorites, book or tags. Choose Daily Review alone or before the shuffled library. Confirm completion from a card or the Library.
- Revisit the last ten cards with Previous. Daily Review advances manually and preserves progress across restarts.
- Customize light and dark colors, fonts and spacing with live previews and saved themes. Editorial is transparent by default.
- Recover missing review quotes and respect Readwise retry times while cached cards stay available.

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
