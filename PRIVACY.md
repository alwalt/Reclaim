# Reclaim browser extension privacy policy

Effective December 15, 2026. This policy covers the standalone Chrome and Firefox extensions. Reclaim has no analytics or developer-operated service that receives your browsing history.

## Chrome Web Store Limited Use

Reclaim’s use and transfer of user data complies with the Chrome Web Store User Data Policy, including its Limited Use requirements. Reclaim uses this data to provide the features described below. We do not sell user data or use it for advertising.

## On your device

**Card placement.** On sites where you allow Reclaim to run, it checks the hostname, page structure, ad labels and element dimensions to find places for cards. Reclaim stores your preferences, personal rules, card data and refresh status in your browser profile. Site preferences and rules can include hostnames.

**Flashcards.** Reclaim reads Anki packages locally and stores the package filename, import date, text and diagrams, deck settings, schedules, recent flashcard identifiers, daily ratings and study time in this browser profile. It uses card visibility and window focus to pause the timer. Studying on websites is optional. Delete a deck from Study to remove its saved data. Reclaim does not send your decks or grades to Anki or other services.

**Previous cards.** Each placement keeps up to ten earlier cards in tab memory for rereading. Reloading the page clears them.

**Reading progress.** To avoid repeating Readwise highlights, Reclaim checks how much of a card is visible and whether the tab is active and the window has focus. Daily Review cards count only when you select **Next** or **Mark viewed**. Other highlights count as seen when at least half the card stays in view for three continuous seconds or when you select **Next**. Preview cards do not count. Reclaim saves your position in the shuffle and which highlights you’ve seen in the current batch. This progress stays in your browser profile and is never sent to Readwise.

**Placement inspection.** While **Inspect placement** is open, Reclaim uses your pointer position and clicks to identify the element you want to inspect and suggest a rule. It does not record a history of pointer movements or clicks. Inspection happens locally. You choose whether to save a rule or share a report.

Cards display on pages you visit. Anyone viewing your screen may see highlights, flashcards or weather. Pause Reclaim on sensitive sites. Replacing an ad visually does not prevent the website from loading it or contacting its providers.

Reclaim does not sync settings, cards or reading progress between browser profiles.

## Network requests

Providers receive your IP address and normal connection information. Reclaim does not send the page you are browsing to its card providers.

- **EasyList** is enabled by default. Reclaim downloads placement rules from easylist.to on first use and daily. Matching happens locally. Clear **Add EasyList rules** in the Library and save to stop downloads and matching.
- **Readwise** is optional. Connecting stores your API token in the browser profile without extra encryption. Reclaim sends it over HTTPS to readwise.io to verify access and import highlights, book information, favorite status and tags. Filters and reading progress stay in this browser profile. It checks for changes daily. If you choose a Daily Review mode, Reclaim also requests your latest review once per local day and on manual refresh. If the review and library both lack text, Reclaim can request up to three individual highlights from Readwise per refresh. It caches review and highlight IDs locally. For items missing from your library, it can also cache the text, title and author for the latest review. It does not save review notes. Selecting **Open in Readwise** opens the highlight on readwise.io using its ID without sending the referring page or API token in the link. When you confirm **Complete Daily Review** on a card or select **Mark Daily Review complete** in the Library, Reclaim checks the latest review and sends an authenticated completion request to Readwise if it still matches. Browsing, clicking Next and refreshing never mark reviews complete.
- **Daily discoveries** are optional. Reclaim requests history and encyclopedia entries from English Wikipedia and vocabulary from English Wiktionary.
- **Weather** is optional. Searching sends your search text to Open-Meteo. The browser stores your selected location and units. Forecast and air quality requests send coordinates to Open-Meteo, and forecasts include unit preferences. Enabled weather refreshes every 30 minutes.

Manual refreshes can also contact enabled providers. Firefox asks for optional data permissions for Readwise authentication and weather location information.

## Sharing a placement report

**Report website** shows a local preview that can include the hostname, version, element details, dimensions and placement rule. **Copy report** puts the text on your clipboard, which may sync through your device settings. **Open GitHub** opens the issue page without attaching the report or sending the referring page. Review and redact details before pasting them into GitHub. Submitted issues are public. Opening external links connects you to the linked service.

## Removing data and getting help

Disabling a source stops its scheduled refreshes. Cached data and saved credentials can remain. **Disconnect & erase** removes the Readwise token, imported library and reading progress from this profile. It leaves your Readwise account intact. Uninstalling the extension normally clears its local storage. Clipboard copies, exported files and data already shared with providers or GitHub are separate.

For questions, [contact the maintainer on GitHub](https://github.com/alwalt/Reclaim/issues). Leave tokens, personal highlights and private site details out of public issues.
