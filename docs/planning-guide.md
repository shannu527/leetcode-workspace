# LeetCode Workspace user and planning guide

**Calendar:** America/Los_Angeles (Pacific time)

Keep this guide in your ongoing ChatGPT planning conversation. Share the guide once, then send a fresh handoff each week. The guide explains how the app works. The handoff supplies your current results and outstanding work. [Open LeetCode Workspace](https://shannu527.github.io/leetcode-workspace/)

## 1. Set up and reconnect

1. Click **Connect Google** and use the Google account you configured for the app.
2. On first use, click **Create tracker**. The app creates a private Google Sheet named **LeetCode Workspace**. Use **Settings → Open Google Sheet** to find it later. Older trackers may still have **Modern Slate** in the name.
3. In **Weekly Planning**, paste the approved Week 1 JSON into **Approved plan JSON** or choose the private JSON file. Click **Review plan**, check the dates and totals, then click **Approve and import**. Check the revision count, total minutes, and Sunday mock against your approved plan.
4. Return to **Overview**. Use the week dropdown if the dashboard is showing a different week.

Google permission lets the app find the tracker in Drive and read and write it in Sheets. It does not provide Gmail inbox access. On the GitHub Pages site, refreshing the same tab can reopen your tracker automatically while the token is valid and the browser keeps the session in memory. If you set up the persistent hosted version, opening it again can renew access after a full close. A new tab, an expired session, a browser that clears the session, or **Settings → Disconnect** can require **Connect Google** again. Use the same account to reopen your existing tracker. A green Google Sheets indicator shows the connection is active.

## 2. Use the app each day

1. Open **Overview → Start revision** or select a problem under **Today’s Revisions**. Overdue regular work comes first. If due work is done and time remains, the queue can offer the next eligible scheduled regular revision.
2. Before attempting the problem, **predict your recall score from 0 to 8**. Write what comes to mind in the note field under each checkpoint, before you check the solution. A one-line trigger is enough. Use ✓ for fully right, ◐ for partially right, and × for missed. ✓ and ◐ count toward the right-answer total, and the report shows them separately. Use the note to capture how much you recalled. On save, an unmarked item counts as missed.

   | Checkbox | Checkpoint | Drill index for plan JSON |
   |---|---|---|
   | C1 | Brute Force | 0 |
   | C2 | Brute Force Complexity | 1 |
   | C3 | Bottleneck | 2 |
   | C4 | Optimized Approach | 3 |
   | C5 | Algorithm Logic | 4 |
   | C6 | Correctness | 5 |
   | C7 | Optimized Complexity | 6 |
   | C8 | Edge Cases | 7 |

3. Answer the five permanent interview follow-ups from your external notes. Write each answer from memory in its **Q1–Q5** note field and use the same three marks. Keep the question text in your external notes. If you looked at the answer, click **Record answer viewed**. Revisit it on another day.
4. Enter **Minutes taken**, your **Actual revision date**, and add any extra observations in **Revision notes**. You can leave the general field blank if you wrote at least one individual recall note. Use **Copy recall for scoring** before saving to share your raw notes. Open a saved attempt and use **Copy assessment report** to share ✓ Correct, ◐ Partially right and ✗ Missed along with both sets of saved notes. If you finish a Monday problem on Tuesday, enter Tuesday. The app preserves Monday as the scheduled date.
5. Click **Save progress** whenever you want to keep your work, including before entering minutes or reaching the follow-ups. Reopen the revision to continue from your latest save. When the session is done, click **Complete revision** or **Complete & next pending**. Only completed revisions count toward recall scores, budgets, or Daily Activity. A completed 0/8 still counts as completed.

### Time, dictate, and review

- Use **Start timer**, **Pause timer**, and **Resume timer** to track time. Timer changes save automatically to Google Sheets. A running timer keeps counting until paused or the revision is completed. The tracked time fills **Minutes taken** unless you enter your own value.
- Explain your approach in the shared **Recall note**. Each checkpoint has its own **Review note** and result. Each follow-up has separate **Recall note**, **Review note**, and **Recall result** fields. Use the arrow beside a note to expand or shrink it.
- Select a note, then choose **Dictate** in the Quick Revision header. Text appears at the cursor as you speak. Choose **Stop** before switching notes. Supported speech engines can use coding vocabulary as hints. If the in-app microphone is unavailable, use your keyboard’s dictation where supported. The browser or keyboard may process speech online.
- Choose a **Coding result** to record how the coding attempt went. Leave it blank if you have no result to record. In a completed revision, you can update recall marks, the coding result, and review notes and save again from **Revision History**. The assessment report and weekly handoff use your latest saved results. Updating marks also updates the scores and checkpoint hit rates on the workbook’s weekly tab.

**Example:** You revise an overdue problem on Tuesday. You predicted 6/8, recalled 5/8 checkpoints and 3/5 follow-ups, and took 13 minutes. Save Tuesday as the actual date and note the missed items. The app shows a prediction gap of +1. For a Medium problem, 13 minutes is within its 15-minute threshold. Use your own results when logging.

**New problems:** Use **New Problems** after solving a problem and documenting its five permanent follow-ups. Search by title, select the numbered catalog match, enter the solved date, and register it. The app checks existing records for duplicates. If the title is missing, add verified catalog metadata in **Settings**. New problem-solving time is separate from the revision budget.

**Daily Activity:** A date turns green when it has at least one saved revision or solved problem. Revisions use their actual revision date and problems use their registered solved date. Select a square to see that day’s work. The desktop view shows the past 12 months. On a narrow screen, use the month arrows to browse dates.

## 3. Review a date range in Overview

1. In **Overview → Daily review**, click the existing date field (calendar icon).
2. Choose **Single day** and select one date, or choose **Date range** inside the calendar and select the first and last dates. Move the pointer or use the arrow keys to preview the span before selecting the last date.
3. The same **Daily review** card lists each matching record by day with **Completed**, **Pending**, or **Newly solved**. Both endpoints are included. Scheduled revisions, completions on their actual dates, and newly solved registrations can all match the range. A carried revision appears once and shows its current status.
4. Click a revision to open its details. Reopen the same date field to select a different span, switch to **Single day** and choose a date, or click **Today**. The cards at the top still summarize the selected week.

Selecting the 14th through the 21st includes both dates and can show records from two approved weeks. This is a review tool. The weekly handoff still includes your full history and outstanding work.

## 4. Follow the weekly rules

- A week runs **Monday through Sunday**. Budget **60 minutes per day and 420 minutes per week** for revisions, including the mock and any drill.
- Regular revision thresholds are **10 minutes for Easy**, **15 for Medium**, and **20 for Hard**. Prioritize outstanding work and preserve original scheduled dates. If the budget runs out, leave unfinished items pending so the planner can carry them forward.
- **Sunday** has one mock on a previously solved problem. Prefer an eligible problem revised least recently. Spend **45 minutes live coding and 15 minutes evaluating recall and follow-ups**. Log the mock through the normal form on its scheduled Sunday. Regular revisions are excluded from Sunday.
- **From Week 2**, when completed assessments show checkpoint misses, schedule one **10-minute drill** for the weakest checkpoint on a day with room. The handoff can propose Monday. Move it within the week if needed to fit the budget. Mark the drill complete in **Weekly Planning**. It counts toward time and leaves the problem’s revision streak and interval intact.

### How the app recommends a revisit

Recommendations use the **actual revision date**. Planning can choose how to place candidates within budget. The app uses these defaults for recommendations.

| Result | Default next recommendation |
|---|---|
| Newly solved, awaiting first revision | 2 days after the solved date |
| Recall 0–5/8 | 2 days |
| Recall 6–7/8, fewer than four correct follow-ups, or answer viewed | 3 days, or 2 days if recall was 0–5/8 |
| Time limit exceeded with otherwise successful recall | 7 days |
| First successful recall | 14 days |
| Second or later consecutive successful recall | 30 days |

Success requires **8/8 checkpoints, at least 4/5 follow-ups, within the time limit, and no answer viewing**. An unsuccessful attempt resets the streak. Use the shortest applicable interval. Preserve the 30-day cap on consecutive successes unless the owner approves a change.

## 5. Exchange the weekly files

| Direction | What to send | Where |
|---|---|---|
| **Website → ChatGPT** | A fresh handoff after your last session of the week | **Weekly Planning → Copy handoff**, then paste it into your planning chat. **Download JSON** is an alternative if you prefer to attach a file. |
| **ChatGPT → Website** | Only the approved next-week schedule JSON | **Weekly Planning → Approved plan JSON**, or **Choose JSON file**. Click **Review plan → Approve and import**. |

The handoff includes historical plans and completed results, outstanding revisions, checkpoint and follow-up hit rates, prediction gaps, time efficiency, newly registered problems, retention recommendations, early retry candidates, and proposed mock and drill details. It can contain your private revision notes, including original recall notes, partial marks and post-save review notes. Share it in your private planning conversation. Your workbook already contains the saved data, so the handoff is the weekly input for planning.

### Instructions to paste into the planning chat

> Use this guide and my latest weekly handoff to propose the next week. Start from the latest approved week. Use only real records from the handoff and keep uncompleted attempts pending. Prioritize unfinished revisions and include their original carry IDs when rescheduling them. Use actual revision dates and the listed retention recommendations. Schedule newly solved problems based on their first-revision recommendations. Keep daily allocation at or below 60 minutes, including a 10-minute weakest-checkpoint drill when required. Reserve Sunday for exactly one 60-minute mock on an eligible previously solved problem. Show me a day-by-day table with minutes and carry-forwards for approval. After I approve it, return only valid JSON in the import format below.

### Approved plan JSON format

Use dates in `YYYY-MM-DD` format. This example is illustrative. For a real import, use numbers, dates, and carry IDs from your tracker.

```json
{
  "start": "2028-06-19",
  "revisions": [
    {"date": "2028-06-19", "number": 1, "carryId": "2028-06-12:1"},
    {"date": "2028-06-25", "number": 20, "mock": true}
  ],
  "drill": {"date": "2028-06-20", "checkpoint": 0}
}
```

- `start` must be a Monday after the latest approved week. Every revision needs a date within that week and a known problem number. Each problem may appear once in that week.
- Set `mock: true` on exactly one Sunday record. A problem with an outstanding regular revision cannot be the mock. For later weeks, use problems that have been tracked historically or registered as newly solved.
- For a carried regular revision, copy the exact `carryId` from its outstanding record. The app preserves the original scheduled date and marks the historical row as carried. Leave `carryId` out for a new scheduled attempt.
- Include `drill` from Week 2 when completed revisions show checkpoint misses. Use the weakest checkpoint’s **zero-based index** from the table above. Schedule it Monday through Saturday and leave 10 minutes for it within that day’s budget. Omit it in Week 1 or when there are no checkpoint misses.
- Review the preview before approving. An approved import creates a new weekly tab and preserves prior tabs.

## 6. Screen reference

| Screen | Purpose |
|---|---|
| **Overview** | View planned, completed and pending work, revision minutes, average scores, newly solved and unique tracked problems, and the Sunday mock. Select a week, a single day, or an inclusive date range. |
| **Today’s Revisions** | Open due or overdue problems, see completed work and registered problems for the review date, and check time remaining. |
| **Quick Revision** | Type or dictate recall notes, mark right or missed items, and save separate corrections in Review notes. |
| **New Problems** | Register a solved problem using a verified title and solved date. |
| **Daily Activity** | Browse active days and see the revisions and solved problems recorded on each date. |
| **Performance Analytics** | Review checkpoint and follow-up hit rates, prediction gaps, time efficiency, and historical trends. Averages use completed attempts. **N/A** means there is insufficient data. |
| **Revision History** | Filter approved records by week and view pending, completed, and carried revisions. |
| **Weekly Planning** | Export results, review recommendations, import and approve a schedule, or mark a checkpoint drill complete. |
| **Settings** | Open the tracker, sync or disconnect Google, switch Day, Night or System appearance, and import privately verified catalog entries. An import replaces the private extension while retaining the bundled catalog. |

## 7. Troubleshooting and future changes

- **Blank Overview after connecting:** Check the week selector and whether the plan was approved in **Weekly Planning**. A reviewed preview still needs **Approve and import**.
- **Disconnected or offline:** Keep the tab open if it has an unsaved attempt. Reconnect with the same account, sync, and check the entry before retrying a save. The installed app can open its public shell offline. Tracker access and confirmed saves require a connection.
- **Plan rejected:** Check the Monday start, Sunday mock, duplicate problem numbers, current carry IDs, and each day’s budget. For Week 2 onward, check that any required drill uses the weakest checkpoint’s index and fits the budget.
- **Requesting changes:** Describe the screen, what you did, what happened, and the behavior you expect. After a feature or rule changes, update this guide along with the app and share the updated guide with the planning chat.

