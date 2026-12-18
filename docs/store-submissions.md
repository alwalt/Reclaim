# Submit a Reclaim release to browser stores

[Run Publish to Browser Stores](https://github.com/alwalt/Reclaim/actions/workflows/stores.yml) from main. Enter a published tag such as `v1.4.3`, select both stores or just one, and leave **Verify only** checked for a dry run. Dry runs need no credentials. They check the GitHub release files and run simulated submissions. They do not test store authentication.

For a live run, uncheck **Verify only**. Live submissions require the latest stable GitHub release after v1.4.2. Check for unfinished drafts and pending reviews in both dashboards first. Chrome publishes the current draft, including pending listing edits. Avoid editing a draft while the workflow runs. Mozilla receives the Firefox ZIP and reviewer source ZIP together. Maintain screenshots, listing text, disclosures and custom release notes in the store dashboards.

## One-time setup

Create two environments under [GitHub Settings → Environments](https://github.com/alwalt/Reclaim/settings/environments). Put each value in the indicated environment, using **Environment secrets** except for the publisher ID. Restrict deployments to the main branch and trusted release tags (`v*`), and protect who can push those refs. The store-preview environment needs no settings.

### firefox

Generate [Mozilla API credentials](https://addons.mozilla.org/en-US/developers/addon/api/key/) as a Reclaim developer. Store the JWT issuer in `AMO_ISSUER` and the JWT secret in `AMO_SECRET`. These credentials act as your Mozilla developer account.

### chrome

1. Enable the [Chrome Web Store API](https://console.cloud.google.com/apis/library/chromewebstore.googleapis.com) in a Google Cloud project.
2. [Create a dedicated service account](https://console.cloud.google.com/iam-admin/serviceaccounts) without project roles. In the [Chrome Web Store dashboard](https://chrome.google.com/webstore/devconsole), open Account and link its email to your publisher. This grants access to that publisher's items. If a service account is already linked, check its existing uses before making changes.
3. Add the publisher ID as an **environment variable** named `CHROME_PUBLISHER_ID`. The extension ID is already configured in the script.
4. Under the service account's Keys tab, create a JSON key if permitted. Save the entire file contents as the **environment secret** `CHROME_SERVICE_ACCOUNT_JSON`. Keep the key out of the repository and logs. Remove the downloaded copy from your computer once stored securely. Rotate or revoke the key in Google Cloud as needed. See [Google's service account instructions](https://developer.chrome.com/docs/webstore/service-accounts).

## Optional automatic submissions

After a successful manual submission, set the **repository variable** `AUTO_SUBMIT_STORES` to `true` under [Actions variables](https://github.com/alwalt/Reclaim/settings/variables/actions) to submit both stores after successful stable tag releases. Remove it or set it to `false` to return to manual runs. A main branch push only previews the latest release.

A successful submission still needs store review. If a job fails or times out, check both dashboards before retrying. Run only the outstanding store. An upload or submission may have succeeded even if its response was lost.
