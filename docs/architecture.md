# Architecture

## Data and authorization

The client uses Google Identity Services with `drive.file`. Drive lists owned files with a private application property. Explicit creation makes an unshared workbook named **LeetCode Workspace**. Discovery uses the same property for existing trackers and runs before creating and again if creation may have succeeded. If concurrent first-run creation produces multiple workbooks, choose one in the UI and reconcile manually in Drive. Tokens and unsaved revision changes stay in memory. Explicit progress saves and timer changes are stored in the private tracker. A same-tab SharedWorker holds the current short-lived Google token during a supported reload. Browser session storage holds only a random tab identifier for connecting to that worker. A new tab starts a separate session, and the app clears the worker token on disconnect or rejected authorization. The service worker caches public app assets.

Sheets stores a schema version and the `America/Los_Angeles` timezone in `_Config`. Dates cross the repository boundary as ISO calendar dates, separate from instants. Each approved week creates one visible Week tab. The first 24 columns are the specified primary fields. Supporting columns include the stable ID, scheduling date in the active week, original scheduling date in column A, carry-forward metadata, and time limit. Hidden sheets hold append-only completion events and registrations, drill rows and private catalog extensions. Week tabs use native checkbox validation and lookup formulas for confirmed assessments. Edit revision records through the app so the workbook can retain its operation history.

The app reads before writing to check current revisions, validates against the current plan, appends with RAW values, then reads back to confirm. The first visible valid event for a stable revision ID is canonical. Retrying the same operation after a lost response reconciles against the prior append. Registrations use the same first-record rule per problem number. A single Sheets batch writes weekly rows, carries and drill data. Carry-forward keeps the original date and stable ID, and marks prior rows as carried. Sheet IDs and titles prevent a second simultaneous import from silently creating the same weekly tab.

Google Sheets is shared storage with API quotas and concurrent callers. Preflight reads and read-back do not provide compare-and-swap or database isolation. Simultaneous writes can leave superseded append rows and concurrent creation can yield more than one file. The client handles these states by showing the confirmed winner or error and offering sync. Check the app for canonical aggregates. The native workbook formulas are intended for inspection, and administrative edits outside the app can invalidate consistency.

## Approved plan JSON

Example with public fixture metadata. Keep approved personal plan files outside the repository or use the ignored suffix `.private.json`.

```json
{
  "start": "2028-06-12",
  "revisions": [
    { "date": "2028-06-12", "number": 1 },
    { "date": "2028-06-18", "number": 20, "mock": true }
  ]
}
```

`start` must be Monday. Each entry supplies a date and known number. Optionally include the canonical title as `name`, difficulty, or `carryId` from the handoff to verify a carry. The app resolves the problem internally and enforces each day’s 60-minute budget. Always include one Sunday mock. For later weeks, if historical checkpoint misses exist, include `"drill": {"date":"YYYY-MM-DD","checkpoint":0}` with the zero-based index of the weakest checkpoint and a weekday with 10 minutes available. Leave drill out for the first week or when there are no misses.

## Recall and PWA

Time and score calculations run in the shared TypeScript model. The recall screen includes no category, algorithm or solution content. If you consult the answer externally, select **Record answer viewed** as you log the attempt. External activity cannot be detected automatically. No solution URLs are present in the recall workflow.

The production build generates a service worker with a fingerprint of the public build and an explicit cache list. It precaches only public shell assets on the app origin and path. Google responses and authorization requests bypass it. The app shows an update prompt when a new worker is waiting. Offline drafts can remain in an open tab. Reloading offline restores the public shell, so open the latest data by connecting or syncing once online.
