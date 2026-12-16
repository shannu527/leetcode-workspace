# Google authorization and GitHub Pages

## Google Cloud

1. In the owner’s Google Cloud account, create or choose a project for this app. Enable the **Google Drive API** and **Google Sheets API**.
2. Configure Google Auth Platform branding, audience and data access. Choose **External** with the owner as a test user for personal evaluation, or **Internal** when your Workspace organization allows it. Follow Google’s publishing requirements for longer-term use.
3. Add the `https://www.googleapis.com/auth/drive.file` scope. Create an OAuth client of type **Web application**. Add `https://shannu527.github.io` as an **Authorized JavaScript origin**. Add `http://localhost:5173` for local testing. For an authenticated HTTPS preview, also authorize the preview’s origin. An origin excludes the repository path. The GIS token client uses a popup flow.
4. Copy only the OAuth **client ID**. Set the Pages repository variable `VITE_GOOGLE_CLIENT_ID` to that ID in **Settings → Secrets and variables → Actions → Variables**. For local development set it in an ignored `.env.local` file and restart Vite.

A client ID is public application configuration. Keep the client secret, tokens and tracker link out of GitHub. Google access tokens exist only in memory and expire. A supported browser can reopen the same tracker after a refresh in the same tab. Use **Connect Google** once the token expires or the browser releases the session. Preserve the OAuth application across devices and rebuilds so Drive discovery continues to find the same resource.

## GitHub Pages

1. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
2. Run **Verify and deploy** on `main`, or push a verified update to `main`. The workflow runs lint, strict type checks, Vitest, Playwright and the production build before Pages deployment.
3. Open `https://shannu527.github.io/leetcode-workspace/`. Connect Google, create the private workbook, import the approved plan, then reconnect from a second device to verify discovery. Record the workbook link privately using **Settings → Open Google Sheet**.
4. For live write acceptance, use an isolated Google test account and disposable test workbook. Complete a fixture revision from one device, sync on the other, and verify the same event and workbook ID. Use only your real assessments in your real tracker.

The app rejects shared or non-owned trackers on open and before mutation. Leave sharing Restricted and use the same connected Drive account to give ChatGPT access through your account. Organization policies can restrict access to Drive applications and Pages deployment.

## Persistent sign-in after closing the app

A separate hosted build can renew Google Sheets access after a tab or Home Screen app fully closes. See [persistent sign-in setup](persistent-sign-in.md) to configure it with your existing OAuth client and private tracker.
