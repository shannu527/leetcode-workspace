# Acceptance report

## Verified in the cloud workspace

| Check | Result |
| --- | --- |
| ESLint, strict TypeScript and production Vite build | Passed |
| Vitest | 10 passed. Inclusive result dates, carry-forward deduplication, date and timezone boundaries, score statistics, intervals, reset rules, Sunday constraints, budgets, plan validation, catalog matching and canonical event decoding. |
| Playwright and Google request fixtures | 13 passed. Overview range previews, keyboard and touch selection, problem statuses, creation, discovery, reauthorization, loss of a save response, duplicate detection, plan review and approval, carry-forward, drill completion, assessment states, and the cross-device flow. |
| Responsive and Day, Night, System appearance | Browser checks at 390, 768 and 1440 pixels. Desktop and mobile screenshots visually inspected in both palettes. |
| Automated accessibility | No axe WCAG A/AA violations on the overview and recall screens under the tested themes. |
| PWA | Verified base-path manifest, offline reload, public-only precache and user-approved activation of a waiting worker. |
| Catalog | 86 metadata entries verified against upstream titles, numbers, difficulties and official links. |
| Private plan | Checked separately against the import validator. 23 revisions, 390 minutes, 30 minutes spare and one Sunday mock. |
| Dependency audit | npm reported zero known vulnerabilities at the time of verification. |

Screenshots use isolated test data. The Git-tracked files and local production build contain no personal study schedule, tracker link, Google credentials or personal revision history.

## Pending live verification

Google authentication, private workbook creation, native Sheet formulas, confirmed live cross-device persistence, GitHub Pages deployment, and native installation on iOS and Android still require live verification. Follow the Google OAuth and Pages setup in [deployment.md](deployment.md). The two simulated Google browser sessions exercised the application protocol against fixtures. They did not contact the owner’s account or create a real spreadsheet.
