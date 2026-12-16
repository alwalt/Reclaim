# Reclaim roadmap

These are proposed milestones. Check off an item when it ships and link the release or pull request. To suggest a change, [open an issue](https://github.com/alwalt/Reclaim/issues/new).

## Shipped in [1.3.10](https://github.com/alwalt/Reclaim/releases/tag/v1.3.10)

- [x] Customize card sections, colors, typography and spacing with saved themes.
- [x] Filter highlights by favorite, book and tag. Respect Readwise rate limits.
- [x] Show Daily Review and let readers confirm completion.
- [x] Show favorite indicators and links to the original Readwise highlights.

## Readwise ideas

- [ ] Offer optional book covers, dates, tags and annotations. Keep personal notes hidden by default.

See the [Readwise API documentation](https://readwise.io/api_deets) for export fields, review endpoints and rate limits.

## 1.4.0 — Anki

- [ ] **Import decks from `.apkg` files.** Start with text cards. Let readers choose which decks appear alongside other cards and review offline without Anki Desktop.
- [ ] **Track reviews locally.** Reveal the answer, then grade it to schedule the next review. Showing or skipping a card leaves its schedule unchanged. Progress stays in the browser profile and does not sync to Anki.

## Future considerations

- [ ] **Browser sync.** Offer optional preference sync within Chrome or Firefox. Keep tokens and reading libraries local.
- [ ] **Settings transfer.** Export and import settings between browsers without credentials or personal content.
- [ ] **Safari.** Evaluate macOS first, then iPhone and iPad.
