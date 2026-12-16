# Persistent Google Sheets sign-in

The current GitHub Pages site supports same-tab refresh while the browser keeps the session alive. For a full close and reopen, deploy the optional Cloudflare Worker and its app assets together. The hosted app can restore a server-side session when a browser tab or Home Screen app opens. It uses the same OAuth client and private Google Sheet.

## One-time setup

1. In Cloudflare, go to **Workers & Pages → Create application → Import a repository**. Connect GitHub and choose the LeetCode Workspace repository. Use the `main` branch and `npm run deploy:persistent` as the deploy command. Wrangler builds the frontend and provisions the session storage using the checked-in configuration. If deploying from a terminal, sign in to Wrangler and run the same command.
2. In the new Worker's **Settings → Variables and Secrets**, set `GOOGLE_CLIENT_ID` to the **existing** Google OAuth web application's client ID. Add `GOOGLE_CLIENT_SECRET` as a **secret** on the Worker. Keep the secret out of GitHub, frontend variables and chat.
3. In **Google Auth Platform → Clients**, edit the same OAuth web client. Under **Authorized redirect URIs**, add the Worker's public origin with `/api/google/callback` appended. The URI must match exactly. Keep any existing Google settings for GitHub Pages if you still use that site.
4. Open the Worker's public URL and select **Connect Google**. Authorize Drive file access with the same Google account you already use. Verify that the existing tracker opens and your prior weeks are visible. Close the tab and open the same hosted URL again to verify that the connection restores.
5. On iPhone or iPad, open the **new hosted URL** in Safari and sign in before choosing **Share → Add to Home Screen**. Launch from the new icon afterward. Safari and the installed app may have separate session storage on some devices. If the installed app asks, sign in there once and then test closing and reopening it.

Google's **External Testing** publishing status generally limits a refresh token to seven days for Drive access. For a longer-lived session, use **In production** on the OAuth Audience page when your consent configuration supports it. This setting governs app authorization. Your Google Sheet still uses its own private sharing settings.

## How the connection works

The same-origin server uses Google's authorization-code flow with state validation and PKCE. The Worker holds the Google client secret, and server-side session storage holds the Google refresh token. The browser carries a random ID in a secure, HttpOnly cookie. The app requests short-lived access in memory when it opens and renews while it is active. The frontend and service worker cache public assets only. Google continues to authorize the `drive.file` scope, and the workbook remains your tracker.

**Disconnect** clears this hosted browser session. You may need to sign in again if Google revokes its grant, you clear site data, or you leave the session unused for 90 days. The app loads fresh tracker data when you open it online. Once you save a change, other devices can pick it up through Google Sheets.

## Development and verification

```sh
npm run build:persistent
npm run deploy:persistent -- --dry-run
```

The persistent build outputs `dist-persistent/` at the site's root. The GitHub Pages build continues to use `dist/` under `/leetcode-workspace/`. The test suite exercises the OAuth flow, renewals, disconnect and cross-origin rejection with a simulated Google endpoint. After deploying, use your own account in Safari and the Home Screen app to verify the live session.
