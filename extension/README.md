# Install Reclaim manually

Sign in to GitHub and open the latest successful [browser build](https://github.com/alwalt/Reclaim/actions/workflows/standalone.yml?query=branch%3Amain). Find **Artifacts** at the bottom.

## Chrome

1. Download **reclaim-chrome-alpha** and extract both ZIPs, one inside the other. Keep the final folder.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

## Firefox

1. Download **reclaim-firefox-alpha** and extract only the outer ZIP.
2. Open `about:debugging#/runtime/this-firefox` and click **Load Temporary Add-on**.
3. Select the inner Firefox ZIP. Firefox removes temporary add-ons on restart.
