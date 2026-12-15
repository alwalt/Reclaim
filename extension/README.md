# Install Reclaim manually

Sign in to GitHub to download Reclaim 0.99.4.

## Chrome

1. [Download Reclaim for Chrome](https://github.com/alwalt/Reclaim/actions/runs/49490153758/artifacts/16856025619). Extract the download, then extract `Reclaim-Chrome-0.99.4.zip` into a folder you’ll keep.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

## Firefox

1. [Download Reclaim for Firefox](https://github.com/alwalt/Reclaim/actions/runs/49490153758/artifacts/16855995694). Extract only the outer ZIP.
2. Open `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on**.
3. Select `Reclaim-Firefox-0.99.4.zip`. Firefox removes temporary add-ons on restart.

If a link expires, open the latest successful [browser build](https://github.com/alwalt/Reclaim/actions/workflows/standalone.yml?query=branch%3Amain) and download **reclaim-chrome-alpha** or **reclaim-firefox-alpha** under **Artifacts**.
