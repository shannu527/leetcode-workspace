# Problem title catalog

The bundled catalog is a curated snapshot of public problem numbers, titles, difficulties and official slugs. Metadata is cross-checked against the English front matter and official-page links in the [Doocs LeetCode project](https://github.com/doocs/leetcode), whose documentation is available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The snapshot and adaptations of that snapshot are distributed under CC BY-SA 4.0 with attribution to Doocs contributors and LeetCode for the linked titles. The app does not bundle descriptions, categories, solutions or follow-up questions.

Catalog selection always requires choosing a specific numbered match. Registrations persist only the canonical number and title, solved date, and internal difficulty or operation metadata. The bundled catalog makes no runtime requests to LeetCode.

To update the public snapshot, add or update entries in `src/catalog.ts`, confirm the numbers and titles against the official pages, and run `python3 scripts/verify-catalog.py`. The script verifies all four fields against source metadata using jsDelivr and keeps only validation output. The official URL format is `https://leetcode.com/problems/{slug}/`.

To add more entries privately, verify the records and import an array in **Settings → Problem catalog**. The import replaces the previous private extension and leaves the bundled catalog available.

```json
[
  { "number": 1, "name": "Two Sum", "difficulty": "Easy", "slug": "two-sum" }
]
```
