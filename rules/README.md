# ReclaimList

Reclaim uses a small subset of EasyList cosmetic filter syntax to find potential card placements. Keep your ad blocker enabled. Reclaim checks the page locally and skips protected content. Restore mode can visually replace specific verified ads.

| File | Example | Effect |
| --- | --- | --- |
| [generic.txt](generic.txt) | `##div.ad-slot` | Consider an empty div with this class on any site. |
| [websites.txt](websites.txt) | `example.org##div[data-promo-space]` | Add a candidate on example.org and its subdomains. |
| [exceptions.txt](exceptions.txt) | `news.example.org#@#div.ad-slot` | Cancel that exact selector on news.example.org and its subdomains. |

Exceptions win regardless of order. A different selector may still match the same element. Choose **This site → Off** in Reclaim to disable all placements locally.

## Supported syntax

- Write one rule per line, up to 512 characters. Blank lines and lines starting with `!` are ignored.
- Use one lowercase domain per scoped rule. Omit protocols, paths and wildcards.
- Combine up to four class, ID or attribute selectors, optionally prefixed with `div`, `aside`, `section` or `ins`. Use simple ASCII names. Attribute tests support `data-*` presence or double-quoted values for `id`, `class` and `data-*` with `=`, `^=` or `$=`.
- Skip selector lists, network filters, arbitrary CSS, scriptlets and executable actions. Full EasyList subscriptions are unsupported.

## Reddit feed posts

The bundled rule `www.reddit.com##shreddit-ad-post` can replace a verified sponsored post in Restore mode. It requires a direct child of the Reddit feed with the promoted class and label. Reclaim keeps the original node and restores it on pause. Restore handles visible sponsored posts and can insert a sibling card when a blocker hides one. Fill skips sponsored posts. Visual replacement does not block downloads or tracking.

To leave these posts alone, add `www.reddit.com#@#shreddit-ad-post` in **My rules**. Personal rules cannot authorize replacement of occupied content.

## Labeled placeholders

Yahoo keeps an empty, hidden ad mount next to a visible label. The following site rule identifies the mount inside an existing generic container.

```text
yahoo.com##div.ad-container:has(> div[id^="top_center-frontpage_"])
```

This exact direct-child ID-prefix pattern is the only supported form of `:has()`. Keep the spacing shown. The parent must already be in generic.txt. Reclaim checks for a hidden empty div followed by a plain div labeled “Advertisement”. Links and mixed content prevent this placement. Restore mode also recognizes a single ad image or frame inside a bundled Yahoo mount, even if the label disappears. A matching exception can cancel the complete rule. Canceling the parent selector disables the associated mount checks too.

For a rail with multiple slots, match the label next to a single empty mount.

```text
yahoo.com##div[id^="sda-LREC3-iframe_"] + div
```

The exact adjacent-sibling form above is restricted to scoped rules and exceptions. The sidebar requires a visible “Advertisement” label following the mount. Fill mode withdraws the card when the mount fills. Restore mode can keep the card when a single image or frame loads in the bundled Yahoo sidebar mount.

Use **This site → Inspect placement** to copy a matching rule or inspect why a slot was skipped. Review any suggested selector against other pages before submitting it.

## Yahoo sponsored stories and sidebar

On the Yahoo homepage, Restore checks for a sponsored row inside the stream list and a matching Taboola ad mount. It can replace that row as a unit, even after its placeholder disappears. A headline or an “Ad” label alone never authorizes replacement. The desktop sidebar can contain several ad mounts. Reclaim checks the full group before replacing it with one card. Fill mode leaves occupied rows and sidebars alone.

## Delayed ads

Restore mode also supports a single image or frame in the Yahoo homepage feed placeholder and recognizable Google ad frames in built-in generic slots. The card stays in place through ad refreshes while the slot still qualifies. If ordinary content appears, Reclaim withdraws its card. Pausing the site restores the original ad visibility. This visual replacement does not prevent network requests.

## Optional EasyList markers

The EasyList importer accepts classes and IDs without requiring ad keywords. It also supports selected attributes, descendant and child selectors, limited `:not()`, `:is()` and positional tests, and one terminal `:has()`. Targets must identify a container by class, ID or attribute. Reclaim considers only div, section, aside and ins elements for imported placements. It supports comma-separated domains, exclusions and domain-scoped cosmetic exceptions. The browser revalidates selectors and activates up to 128 candidates per page. Network rules, scriptlets and style actions are ignored.

In Restore mode a full EasyList match can replace a populated container, including a sponsored post on X. No second label or site rule is required. Reclaim checks space, skips protected areas such as forms and navigation, and avoids duplicate cards inside replaced elements. Populated slots matched only by position or inline style are skipped because inserting a card can change the match. The original element stays in the page and reappears when the match ends or Reclaim is turned off, unless another blocker hides it. Fill mode leaves populated slots alone. Personal rules alone cannot authorize replacing occupied slots.

## Distribution

Use **My rules** to try selectors before contributing. Personal rules stay in the current browser profile and use the same syntax as community rules.

The extension build validates all three lists and embeds the rules in `content.js`. Update the extension to get new built-in rules. Optional EasyList updates run independently.

See [Contributing](../CONTRIBUTING.md) for tests and reporting instructions.
