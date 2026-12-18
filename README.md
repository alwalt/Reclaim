# Reclaim for Chrome and Firefox

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=flat&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/alwalt)

Reclaim turns ad spaces into reading breaks. See your Readwise highlights, Anki flashcards, a word of the day, history, Wikipedia articles and local weather while you browse. The browser extension works alongside your ad blocker and keeps a library on this device for offline use.

![The same Reddit feed before and after Reclaim replaces a sponsored post with a sample Readwise highlight from Walden](docs/screenshots/reddit-comparison.png)

## Install Reclaim

| Browser | Extension store |
| --- | --- |
| Chrome 120+ | [Install from the Chrome Web Store](https://chromewebstore.google.com/detail/reclaim/eoolgeekgeffpoiemipnalpnjmigegbe) |
| Firefox 142+ | [Install from Firefox Add-ons](https://addons.mozilla.org/addon/reclaim-cards/) |

This README covers the latest code. Store releases may lag behind. See the [changelog](CHANGELOG.md) for features by version.

[Manual installation](extension/README.md) · [GitHub releases](https://github.com/alwalt/Reclaim/releases)

## Study Anki decks

Open **Library → Anki decks** and choose an `.apkg` file. Review the deck names and counts before importing. Start a study session or enable **Study while browsing** and choose a placement mode.

- **Once per page** uses the first supported space.
- **Every N placements** defaults to every third space. Set the interval from 2 to 100.
- **Mixed** includes Anki in **Cards & rules → Card mix**. Set the Anki weight there to control how often questions appear. Deck weights choose between decks. To fill every eligible space with questions, turn off the other sources. Spaces stay untouched when no questions are due.

New placements favor different ready questions. Unanswered cards can return and never count as reviews.

Reclaim reads two-field text cards and simple multi-field templates in legacy packages, including PNG diagrams and still frames from GIFs. It skips cloze cards and starts a new schedule on this device. Open a deck to choose **Card order**. The default, **Due first + Shuffle**, prioritizes scheduled reviews and randomizes new cards. **Shuffle** mixes all ready cards and **Sequential** follows import order. Only grading an answer changes its schedule. Under **Imported packages**, each file lists its decks. **Remove** deletes one deck and its local progress. Updating a deck keeps progress for matching cards. Progress stays in your browser and does not sync to Anki.

## Get started

1. Open **Library → Preview cards** to try five vocabulary cards offline. No account is required.
2. Choose your sources in **Library**. Connect Readwise for highlights or choose a city for weather. Each browser profile keeps its own settings and library.
3. Reload open tabs and pin Reclaim to your toolbar for quick access to site controls.

## Customize cards

Open **Display → Customize cards**. Editorial is transparent by default. Turn off **Transparent card background** to set separate colors for the header, body and footer. Start with a theme and preview a reading or weather card. Edit light and dark colors separately, then select **Apply appearance**. Use **Save preset** to keep a named copy in this browser. **Reset appearance** restores Editorial when you apply it and keeps your presets.

Choose a font for the body, header and footer separately. Available fonts vary by device, so Reclaim uses a similar local font when needed.

Expand **Header** to style the source label and Next button. **Body** controls text and alignment. **Footer** lets you hide the Readwise book title or author while keeping source credits visible. Under **Borders & spacing**, adjust the border and padding.

## Your library

A ★ marks a Readwise favorite. **Open in Readwise ↗** opens the original highlight in a new tab. Hide either under **Display → Customize cards → Footer**.

Under **Readwise → Readwise selection**, keep the entire library, repeat only highlights from your latest Daily Review, or show the review first and then shuffle the remaining library. Use **← Previous** to reread up to ten earlier cards in the same spot. Rotation pauses until you return with **Next**. Reloading clears the history. Daily Review counts each unique highlight once across all placements when you click **Next** or **Mark viewed**. The count excludes the current highlight until you click. Reshuffling prioritizes unread highlights. Reclaim checks once per day or when you refresh. If a review highlight is missing from the library, Reclaim uses the text from the review when available. Clear filters to allow these cards because Readwise may omit filter details. With no matches, Daily Review only skips Readwise cards and Daily Review first uses the library. Other sources keep working. After viewing every highlight, select **✓ Complete Daily Review** on a card and confirm to update Readwise. You can also finish from the Library. Filters and missing imports can leave highlights unseen. Refresh to pick up completion from another device.

Under **Readwise → Filter highlights**, choose favorites, a book or article, or tags. A highlight can match any included tag. Exclusions always win. Save to apply your selection to Next and Reshuffle. Clear filters and save to return to the whole library.

Choose which sources appear and how often you see them. The Firefox preview below uses sample data.

![Reclaim Library with Readwise highlights enabled, daily discoveries and card rotation settings](docs/screenshots/library.png)

## Browser controls

Click the Reclaim icon to inspect a placement, change how cards look, pause a site or add a rule.

**Add EasyList rules (recommended)** is on by default. In **Restore hidden spaces**, Reclaim can replace ads that have already loaded when their containers match EasyList. Choose **Fill existing spaces** to leave occupied slots alone. To use only [built-in](rules/README.md) and personal rules, clear the checkbox in **Library → Cards & rules → Placement rules** and save.

## Project links

[Full roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md)

## Data sources and licenses

Read the [privacy policy](PRIVACY.md) for details about local storage, provider requests and reporting placement problems.

Reclaim optionally adapts [EasyList](https://easylist.to/easylist/easylist.txt) by [The EasyList authors](https://easylist.to/). It extracts a subset of ad-related cosmetic selectors, removes duplicates and applies domain exclusions and exceptions locally. The adapted markers remain under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

[Third-party notices](THIRD_PARTY_NOTICES.md) cover EasyList, Wikipedia, Wiktionary, Open-Meteo, CAMS, GeoNames and Readwise. The free weather API and personal Readwise integration are for non-commercial use.
