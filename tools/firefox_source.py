"""Package the inputs for Mozilla review and verify the Firefox ZIP independently."""
from importlib.metadata import version as installed
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

from tools.build_extension import root, version, STUDY, VENDOR

# Only build inputs belong here. Never include local profiles or submission notes.
INPUTS = (
    "extension/sidebar.html", "extension/package.json", "extension/package-lock.json",
    *(f"extension/{name}" for name in STUDY),
    *(f"extension/node_modules/{path}" for path in VENDOR.values()),
    "LICENSE", "PRIVACY.md", "THIRD_PARTY_NOTICES.md", "tools/placement_rules.py",
    "tools/__init__.py", "tools/build_extension.py", "extension/preview.html",
    "rules/generic.txt", "rules/websites.txt",
    "rules/exceptions.txt", "extension/manifest.json", "extension/client.js",
    "extension/options.html", "extension/options.css", "extension/options.js",
    "extension/worker.js", "extension/sources.js", "extension/cosmetic.js", "extension/appearance.js",
)


def package():
    binary = root / "dist" / f"Reclaim-Firefox-{version}.zip"
    output = binary.with_name(binary.stem + "-source.zip")
    original = binary.read_bytes()
    py = f"python{sys.version_info.major}.{sys.version_info.minor}"
    notes = f"""# Reclaim {version} Firefox source

From the extracted directory, use CPython {sys.version.split()[0]} and run

```sh
{py} -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-review.txt
python -m tools.build_extension --browser firefox
```

Compare dist/Reclaim-Firefox/ to the unpacked add-on. The ZIP is
dist/{binary.name}. Compression can differ between platforms.

tools/build_extension.py inserts the appearance editor, shared cosmetic selector validator, validated placement lists and selector
patterns into extension/client.js to produce content.js. tools/placement_rules.py
validates the lists. The build adapts extension/manifest.json for Firefox,
generates icons with Pillow and renders PRIVACY.md as the offline privacy page.
Third-party distributions are included verbatim from npm (see extension/package-lock.json).
No accounts, tokens or running services are required.
"""
    pins = f"Pillow=={installed('Pillow')}\n"
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        candidate = Path(tmp) / output.name
        files = {name: (root / name).read_bytes() for name in INPUTS}
        files.update({"README.md": notes.encode(), "requirements-review.txt": pins.encode()})
        with zipfile.ZipFile(candidate, "w") as archive:
            for name, data in sorted(files.items()):
                archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
        work = Path(tmp) / "review"
        with zipfile.ZipFile(candidate) as archive:
            archive.extractall(work)
        subprocess.run([sys.executable, "-E", "-m", "tools.build_extension",
                        "--browser", "firefox"], cwd=work, check=True)
        if (work / "dist" / binary.name).read_bytes() != original:
            raise RuntimeError("Reviewer build differs from the Firefox package")
        candidate.replace(output)
    print(f"Verified Firefox source archive: {output}")


if __name__ == "__main__":
    package()
