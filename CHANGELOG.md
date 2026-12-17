# Changelog

## 1.4.0 (unreleased)

- Keep Anki visible in the weight list and explain how to enable it. Website placement help now describes all three modes.

- Adjust Anki frequency in Card mix when using Mixed placement. Import a deck from the starter prompt to replace the sample vocabulary.

- Save all Anki deck settings and study preferences from the Library’s fixed bottom bar.

- Fix stalled Anki timers when multiple cards are visible. Each question now shows its own seconds remaining.

- Mixed replaces Study only and respects your enabled sources. Turn off other sources for Anki alone.

- Choose how often Anki appears while browsing. Website flashcards follow the card background setting and rotate through eligible questions without grading them.

- Keep Once per page stable on scrolling feeds, improve preview contrast, and separate weather settings, dropdowns and action buttons.

- Choose Sequential, Shuffle or Due first + Shuffle per Anki deck. The default prioritizes due reviews and randomizes new cards.

- Open the info buttons beside Anki settings for examples of deck order, weights, retention and timers.

- Pause Weather, Readwise, Discoveries or Anki from the top of its page without losing settings or study progress.

- Navigate sources from the dashboard sidebar. See deck imports grouped by filename and remove individual decks.

- Import multiple decks with text and supported diagrams from Anki packages and update matching cards without resetting progress.
- Study in the Library or dedicate one space per page to flashcards. Set a countdown and optional answer reveal per deck.
- Schedule reviews locally with FSRS. Choose deck order, daily review limits and retention targets, and see daily ratings and study time.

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
