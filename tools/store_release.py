"""Download and inspect published Reclaim assets without executing release code."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile

BASE = "https://api.github.com/repos/alwalt/Reclaim/releases/"
GUID = "reclaim@alwalt.github.io"


def fetch(url):
    return subprocess.check_output(["curl", "-fsSL", "--proto", "=https",
                                    "--max-time", "90", "--retry", "2", url])


def verify(tag, store, dry_run, directory):
    if dry_run and tag == "latest":
        tag = json.loads(fetch(BASE + "latest"))["tag_name"]
    if not re.fullmatch(r"v[1-9]\d*\.\d+\.\d+", tag) or store not in ("chrome", "firefox"):
        raise ValueError("Expected a stable release tag and chrome or firefox")
    version = tag[1:]
    if not dry_run and tuple(map(int, version.split("."))) <= (1, 4, 2):
        raise ValueError("Live submissions start at v1.4.3")
    release = json.loads(fetch(BASE + ("tags/" + tag if dry_run else "latest")))
    if release["tag_name"] != tag or release["prerelease"] or release["draft"]:
        raise ValueError("Live submissions require the latest published stable release")
    assets = {a["name"]: a["digest"] for a in release["assets"]}
    directory.mkdir(parents=True, exist_ok=True)
    base = f"Reclaim-{store.title()}-{version}"

    def download(suffix):
        name = base + suffix
        data = fetch(f"https://github.com/alwalt/Reclaim/releases/download/{tag}/{name}")
        digest = hashlib.sha256(data).hexdigest()
        if assets.get(name) != "sha256:" + digest:
            raise ValueError(f"Missing or mismatched release digest for {name}")
        (directory / name).write_bytes(data)
        return digest

    digest = download(".zip")
    download(".sha256")
    if (directory / (base + ".sha256")).read_text().split() != [digest, base + ".zip"]:
        raise ValueError("Checksum mismatch")
    with zipfile.ZipFile(directory / (base + ".zip")) as package:
        manifest = json.loads(package.read("manifest.json"))
        if manifest["name"] != "Reclaim" or manifest["version"] != version or package.testzip():
            raise ValueError("Invalid extension package")
    if store == "firefox":
        if manifest["browser_specific_settings"]["gecko"]["id"] != GUID:
            raise ValueError("Incorrect Firefox ID")
        download("-source.zip")
        with zipfile.ZipFile(directory / (base + "-source.zip")) as source:
            if json.loads(source.read("extension/manifest.json"))["version"] != version or source.testzip():
                raise ValueError("Invalid reviewer source archive")
            source.getinfo("README.md")
    elif "minimum_chrome_version" not in manifest:
        raise ValueError("Expected a Chrome package")
    print(f"Verified {base} ({digest}). " + ("Dry run only." if dry_run else "Ready to submit."))


if __name__ == "__main__":
    verify(os.environ["RELEASE_TAG"], os.environ["STORE"], os.getenv("DRY_RUN") != "false",
           Path(os.environ["RUNNER_TEMP"]) / "store")
