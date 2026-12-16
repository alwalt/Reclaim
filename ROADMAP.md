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

## Anki study tools

Keep decks, schedules and review history in this browser profile. Study offline without Anki Desktop. Progress does not sync back to Anki.

- [x] **1.4.0 — Decks.** Import text cards from `.apkg` files. Let readers enable individual decks and see card counts.
- [ ] **1.4.1 — Study cards.** Expand the existing dedicated placement and Library sessions with mixed and study-only modes.
- [x] **1.4.2 — Scheduling.** Use FSRS with Again, Hard, Good and Easy ratings. Show the next interval for each rating. Support daily limits and retention targets per deck. Only a rating changes the schedule.
- [ ] **1.4.3 — Statistics.** Show daily goal progress, due cards, streaks, study time, response times, retention, ratings by deck and a review activity heatmap.
- [ ] **1.4.4 — More card types.** Support images, audio and cloze deletions.
- [ ] **1.4.5 — Backup and restore.** Export and restore study progress.

### Answer timer for 1.4.1

- [ ] Offer a countdown ring alongside the existing progress bar and hidden timer.
- [x] Start when at least half the question is visible in the focused tab. Pause below that threshold or when the tab loses focus. Resume from the remaining time. Run only one timer across tabs.
- [x] Stop when the answer is revealed. At zero, leave the question visible unless the reader enabled automatic reveal. Never grade a card on timeout, reveal or skip.

## Future considerations

- [ ] **Browser sync.** Offer optional preference sync within Chrome or Firefox. Keep tokens and reading libraries local.
- [ ] **Settings transfer.** Export and import settings between browsers without credentials or personal content.
- [ ] **Safari.** Evaluate macOS first, then iPhone and iPad.
