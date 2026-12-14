"""Preview one Readwise highlight interactively. No saved Readwise credentials."""
import getpass
import http.client
import json
import sys
import ssl
from pathlib import Path
import warnings
from reclaim import request, APIError


def readwise_connection():
    ctx = ssl.create_default_context()
    # Python.org macOS builds can have an empty OpenSSL trust store.
    if sys.platform == "darwin" and not ctx.cert_store_stats()["x509_ca"]:
        try:
            import certifi
            bundle = certifi.where()
        except ImportError:
            bundle = "/etc/ssl/cert.pem"
        if not Path(bundle).is_file():
            raise ValueError("Missing CA bundle. Install certifi for this Python interpreter.")
        ctx.load_verify_locations(cafile=bundle)
    return http.client.HTTPSConnection("readwise.io", context=ctx, timeout=20)


def fetch(path, token):
    conn = readwise_connection()
    try:
        conn.request("GET", "/api/v2/" + path, headers={
            "Authorization": "Token " + token, "Accept": "application/json",
        })
        res = conn.getresponse()
        if res.status in (401, 403):
            raise ValueError("Readwise rejected this token. Check your Readwise access token.")
        if res.status != 200:
            raise ValueError(f"Readwise returned HTTP {res.status}. Try again later.")
        return json.loads(res.read())
    finally:
        conn.close()


def sample(token):
    page = fetch("highlights/?page_size=1", token)
    if not page["results"]:
        return None
    h = page["results"][0]
    book = fetch(f"books/{int(h['book_id'])}/", token) if h.get("book_id") else {}
    return {"kind": "highlight", "source": "readwise", "external_id": str(int(h["id"])),
            "body": h["text"], "title": book.get("title") or "", "by": book.get("author") or ""}


def main():
    if sys.argv[1:] == ["--check"]:
        conn = readwise_connection()
        try:
            conn.connect()
            print("Readwise TLS certificate and hostname verified.")
        finally:
            conn.close()
        if request("/health", role=None).get("ok"):
            print("Reclaim HTTPS health check passed.")
        else:
            sys.exit("Reclaim health check failed.")
        return
    if sys.argv[1:]:
        sys.exit("Run without arguments for the trial or use --check to test connections.")
    if not sys.stdin.isatty():
        sys.exit("Run in an interactive terminal on your Mac.")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        token = getpass.getpass("Readwise token (hidden, used once for this session) > ").strip()
    if not token or not token.isascii() or not token.isalnum() and not all(
            c.isalnum() or c in "._~+/=-" for c in token):
        sys.exit("Paste only the token, without a prefix.")
    card = sample(token)
    del token
    if not card:
        print("Your Readwise account returned no highlights.")
        return
    print("\nReadwise preview")
    for field in ("body", "title", "by"):
        if card[field]:
            print("".join(c for c in card[field] if c.isprintable() or c == "\n"))
    if input("\nSave or update this one highlight in Reclaim? [y/N] ").strip().lower() in ("y", "yes"):
        result = request("/v1/cards", card)
        print("Reclaim card", result["card"]["id"], result["result"])
    else:
        print("No changes made.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("Cancelled.")
    except ssl.SSLCertVerificationError:
        sys.exit("Certificate verification failed. Run python3 -m tools.readwise_trial --check to isolate the connection.")
    except (OSError, ValueError, APIError, http.client.HTTPException, getpass.GetPassWarning) as exc:
        sys.exit(str(exc))
