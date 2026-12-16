# LeetCode Workspace

A private revision and technical interview practice app. React, strict TypeScript, Vite, Tailwind CSS, Lucide and Recharts power the interface. Google Sheets stores the tracker and Google Drive discovers it across devices.

## Get started

1. Open the published workspace and select **Connect Google** using your own Google account.
2. Select **Create tracker** once. On another device, connect using the same account and OAuth application to reopen it.
3. Open **Weekly Planning** and import your private approved plan. Review the dates, allocation and Sunday mock before selecting **Approve and import**.
4. Open **Quick Revision**, predict your score, and attempt the problem and its externally documented follow-ups. Mark the checkpoints and follow-ups you recalled. Enter the actual date, minutes and a short trigger plus explanations for missed items. Select **Save & next pending** to continue.
5. Use **New Problems** to register a solved problem by title and date once you have documented its five follow-ups. Use **Weekly Planning** to copy or download the private handoff for your planning conversation, then import the approved next week.

Connect the same Google Drive account in ChatGPT to select the workbook from that account, or upload the handoff to your private planning conversation. Keep Drive sharing set to **Restricted**. The app has no OpenAI API dependency.

## Development

Use Node 24 and npm. Commit the lockfile when changing dependencies.

```sh
npm ci
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The app uses `/leetcode-workspace/` locally and on GitHub Pages. The development server uses port 5173. Playwright starts the development server and a production preview on port 4173, so stop those ports before running the test suite. To use a preinstalled Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Browser tests mock Google’s endpoints and identity client and write to in-memory fixtures.

The optional [persistent sign-in setup](docs/persistent-sign-in.md) supports reopening after the browser or Home Screen app closes.

See the [user and planning guide](docs/planning-guide.md), [Google OAuth and deployment](docs/deployment.md), [architecture and plan format](docs/architecture.md), [catalog source and maintenance](docs/catalog.md), and the [acceptance report](docs/acceptance.md).
