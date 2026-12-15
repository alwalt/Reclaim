# Reclaim roadmap

These ideas are listed in suggested priority order. Check off an item when it ships and link the release or pull request. To suggest a change, [open an issue](https://github.com/alwalt/Reclaim/issues/new).

## Readwise

### Next

- [ ] **Filter highlights by favorite, book or tag.** Let readers include or exclude tags and keep the entire library as the default. Refresh existing libraries once to pick up missing metadata. Apply filters locally to both Next and Shuffle, and explain when no highlights match.
- [ ] **Respect Readwise rate limits.** When a request returns HTTP 429, honor `Retry-After` across scheduled syncs, manual refreshes and browser restarts. Show when the next attempt is available. Keep cached cards working and use the existing retry delays if the header is missing.

### Later

- [ ] **Offer Daily Review as a card source.** Let readers choose the daily selection alone or show it before the rest of their shuffled library. Cache the selection and handle days without a review. Displaying a card should leave review completion under the reader’s control.
- [ ] **Offer more context on reading cards.** Add optional book covers, highlight dates, tags, favorite indicators, annotations and links back to Readwise. Keep personal notes hidden by default and avoid fetching covers on every page view.

### Explore separately

- [ ] **Save selected text to Readwise.** This would introduce writes to the reader’s account. Before enabling it, review permissions and privacy, let readers preview the selected text, title and URL, and require an explicit save action.

See the [Readwise API documentation](https://readwise.io/api_deets) for export fields, review endpoints and rate limits.

## Anki

- [ ] **Import decks from `.apkg` files.** Start with text cards. Let readers choose which decks appear alongside other cards and review offline without Anki Desktop.
- [ ] **Track reviews locally.** Reveal the answer, then grade it to schedule the next review. Showing or skipping a card leaves its schedule unchanged. Progress stays in the browser profile and does not sync to Anki.
