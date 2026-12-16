# Reclaim roadmap

These are proposed milestones. Check off an item when it ships and link the release or pull request. To suggest a change, [open an issue](https://github.com/alwalt/Reclaim/issues/new).

## 1.2.0 — Card appearance

- [ ] **Choose a starting theme.** Offer Editorial, Midnight, Sepia, Forest, Minimal and Terminal. Keep the original design as the default.

- [ ] **Style individual sections.** Customize the header, Next button, body and footer. Keep required credits visible and support transparent backgrounds.

- [ ] **Customize card colors.** Choose background, text, accent and border colors. Preview reading and weather cards, flag low contrast and offer a reset to the default colors.
- [ ] **Adjust typography and spacing.** Choose a font, text size, line spacing and padding. Keep long highlights readable in narrow spaces.
- [ ] **Save custom themes.** Name and reuse presets, with separate palettes for light and dark mode.

## 1.3.0 — Readwise

### Next

- [ ] **Filter highlights by favorite, book or tag.** Let readers include or exclude tags and keep the entire library as the default. Refresh existing libraries once to pick up missing metadata. Apply filters locally to both Next and Shuffle, and explain when no highlights match.
- [ ] **Respect Readwise rate limits.** When a request returns HTTP 429, honor `Retry-After` across scheduled syncs, manual refreshes and browser restarts. Show when the next attempt is available. Keep cached cards working and use the existing retry delays if the header is missing.

### Later

- [ ] **Offer Daily Review as a card source.** Let readers choose the daily selection alone or show it before the rest of their shuffled library. Cache the selection and handle days without a review. Displaying a card should leave review completion under the reader’s control.
- [ ] **Offer more context on reading cards.** Add optional book covers, highlight dates, tags, favorite indicators, annotations and links back to Readwise. Keep personal notes hidden by default and avoid fetching covers on every page view.

See the [Readwise API documentation](https://readwise.io/api_deets) for export fields, review endpoints and rate limits.

## 1.4.0 — Anki

- [ ] **Import decks from `.apkg` files.** Start with text cards. Let readers choose which decks appear alongside other cards and review offline without Anki Desktop.
- [ ] **Track reviews locally.** Reveal the answer, then grade it to schedule the next review. Showing or skipping a card leaves its schedule unchanged. Progress stays in the browser profile and does not sync to Anki.

## Future considerations

- [ ] **Browser sync.** Offer optional preference sync within Chrome or Firefox. Keep tokens and reading libraries local.
- [ ] **Settings transfer.** Export and import settings between browsers without credentials or personal content.
- [ ] **Safari.** Evaluate macOS first, then iPhone and iPad.
