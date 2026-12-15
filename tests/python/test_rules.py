from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools import placement_rules
from tools.build_extension import client


class ReclaimList(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.write("generic", "##div.ad-slot")
        self.write("websites", 'example.org##div[data-ad="top"]')
        self.write("exceptions", "news.example.org#@#div.ad-slot")

    def write(self, name, rule):
        (self.root / (name + ".txt")).write_text("! comment\n\n" + rule + "\n")

    def test_lists(self):
        data = placement_rules.placement_rules(self.root)
        self.assertEqual(data["generic"], ["div.ad-slot"])
        self.assertEqual(data["sites"]["example.org"], ['div[data-ad="top"]'])
        self.assertEqual(data["exceptions"]["news.example.org"], ["div.ad-slot"])

    def test_reject_invalid_rules_with_location(self):
        for name, rules in {
            'generic': ['##div[id^="ad_"] + div', "##*", "##div", "##.a,body", "##div.ad:remove()", "site.org##.ad",
                        "##[id]", "##div.ad-slot:has(> div[id^=\"ad_\"])"],
            'websites': ['example.org##div[id^="ad_"] + a', "##.ad", "bad..org##.ad", "example.org##+js(foo)", "||example.org^",
                         "example.org##div.ad-slot:has(> iframe)", "example.org##.a{display:none}",
                         'example.org##.unknown:has(> div[id^="ad_"])'],
            "exceptions": ["#@#.ad", "example.org##.ad", "example.org#@#body"],
        }.items():
            original = (self.root / (name + ".txt")).read_text()
            for rule in rules:
                with self.subTest(rule=rule), self.assertRaisesRegex(ValueError, name + ".txt:3 "):
                    self.write(name, rule)
                    placement_rules.placement_rules(self.root)
            (self.root / (name + ".txt")).write_text(original)

    def test_sponsored_scope(self):
        self.write("websites", "www.reddit.com##shreddit-ad-post")
        self.assertEqual(placement_rules.placement_rules(self.root)["sites"]["www.reddit.com"], ["shreddit-ad-post"])
        for rule in ("example.com##shreddit-ad-post", "www.reddit.com##shreddit-post", "reddit.com##shreddit-ad-post"):
            self.write("websites", rule)
            with self.assertRaises(ValueError):
                placement_rules.placement_rules(self.root)

    def test_duplicate(self):
        self.write("generic", "##.ad\n##.ad")
        with self.assertRaisesRegex(ValueError, "generic.txt:4 Duplicate"):
            placement_rules.placement_rules(self.root)

    def test_bundle(self):
        script = client()
        self.assertIn("top_center-frontpage_", script)
        self.assertNotIn("// @placement-rules", script)
