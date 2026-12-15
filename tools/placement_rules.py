"""Validate the placement lists embedded in the browser extension."""
import re

_DOMAIN = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}")
_ATOM = r'(?:[.#][a-zA-Z_][\w-]*|\[(?:(?:id|class)[\^$]?="[a-zA-Z0-9_.-]+"|data-[a-z0-9_-]+(?:[\^$]?="[a-zA-Z0-9_.-]+")?)\])'
_SELECTOR = re.compile(r"(?:div|section|aside|ins)?" + _ATOM + r"{1,4}", re.ASCII)


def placement_rules(directory):
    """Read each list once at build time, retaining source locations for diagnostics."""
    result = {"generic": [], "sites": {}, "exceptions": {}}
    for filename, group in (("generic", "generic"), ("websites", "sites"), ("exceptions", "exceptions")):
        path = directory / (filename + ".txt")
        for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            line = raw.strip()
            if not line or line.startswith("!"):
                continue
            def invalid(reason):
                raise ValueError(f"{path.name}:{number} {reason}")
            domain, sep, selector = line.partition("#@#" if group == "exceptions" else "##")
            if not sep or len(line) > 512:
                invalid("Missing separator or oversized rule")
            if group == "generic":
                if domain:
                    invalid("Generic rules must start with ##")
                rules = result[group]
            else:
                if len(domain) > 253 or not _DOMAIN.fullmatch(domain):
                    invalid("Expected one lowercase domain")
                rules = result[group].setdefault(domain, [])
            if ":has(" in selector:
                parent, _, child = selector.partition(":has(> ")
                if group == "generic" or parent not in result["generic"] or not re.fullmatch(
                        r'div\[id\^="[a-zA-Z0-9_-]+"\]\)', child):
                    invalid("Expected a generic parent and a scoped direct child ID prefix")
            elif group != "generic" and re.fullmatch(r'div\[id\^="[a-zA-Z0-9_-]+"\] \+ div', selector):
                pass  # A plain label immediately following an empty ad mount.
            elif domain == "www.reddit.com" and selector == "shreddit-ad-post":
                pass  # Dedicated feed component, verified separately in the browser.
            elif not _SELECTOR.fullmatch(selector):
                invalid("Unsupported placement selector")
            if selector in rules:
                invalid("Duplicate placement rule")
            rules.append(selector)
    return result
