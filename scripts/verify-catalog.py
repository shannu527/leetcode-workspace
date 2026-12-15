"""Verify the checked-in catalog against Doocs' public English problem metadata."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import subprocess
from urllib.parse import quote

SOURCE = "https://cdn.jsdelivr.net/gh/doocs/leetcode@main/solution/"
ROOT = Path(__file__).resolve().parents[1]
ENTRIES = re.compile(r"\[(\d+),'([^']+)','(Easy|Medium|Hard)','([a-z0-9-]+)'\]")


def verify(entry):
    number, title, difficulty, slug = entry
    lower = (int(number) // 100) * 100
    filename = f"{lower:04d}-{lower + 99:04d}/{int(number):04d}.{title}/README_EN.md"
    response = subprocess.run(
        ["curl", "-fsSL", "--max-time", "16", "--retry", "2", "--retry-all-errors", SOURCE + quote(filename, safe="/")],
        capture_output=True, text=True, check=False,
    )
    if response.returncode:
        return f"#{number}: source path unavailable ({title})"
    source_title = re.search(r"^# \[(\d+)\. (.+?)\]\(https://leetcode\.com/problems/([a-z0-9-]+)/?\)", response.stdout, re.M)
    source_difficulty = re.search(r"^difficulty: (Easy|Medium|Hard)\s*$", response.stdout, re.M)
    if not source_title or source_title.groups() != (number, title, slug) or not source_difficulty or source_difficulty[1] != difficulty:
        return f"#{number}: metadata mismatch {source_title.groups() if source_title else None}, {source_difficulty[1] if source_difficulty else None}"
    return None


def main():
    entries = ENTRIES.findall((ROOT / "src/catalog.ts").read_text())
    if not entries:
        raise SystemExit("No catalog entries found")
    with ThreadPoolExecutor(max_workers=8) as executor:
        errors = [error for error in executor.map(verify, entries) if error]
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"Verified {len(entries)} title, number, difficulty and slug records.")


if __name__ == "__main__":
    main()
