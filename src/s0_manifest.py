"""S0: inventory of Data/raw (no network).

The three sources were already cloned with git, so S0 records provenance instead
of downloading: repo URL + commit, per-file row count, size and sha256.

Outputs
  Data/raw/MANIFEST.md                         (gitignored, next to the data)
  Data/raw/MANIFEST_hawkeye_files.csv          (one row per Hawk-Eye pbp/trajectory file)
  Data/processed/shared/DATA_MANIFEST.md       (tracked copy of MANIFEST.md)

Run: python src/s0_manifest.py
"""
from __future__ import annotations

import csv
import datetime as dt
import hashlib
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw"
SHARED = ROOT / "Data" / "processed" / "shared"

# Files the pipeline needs, per repo folder (glob patterns relative to the repo root).
REPOS = {
    "mcp": {
        "label": "Match Charting Project (Jeff Sackmann / Tennis Abstract)",
        "patterns": ["charting-[mw]-matches.csv", "charting-[mw]-points-2020s.csv",
                     "charting-[mw]-stats-*.csv", "data_dictionary.txt", "README.md"],
    },
    "sackmann": {
        "label": "Sackmann ATP/WTA mirror (Aneeshers/tennis-sackmann-archive)",
        "patterns": [f"{lg}/{lg}_matches_{y}.csv" for lg in ("atp", "wta")
                     for y in (2019, 2020, 2021, 2024, 2025, 2026)]
                    + ["atp/atp_players.csv", "wta/wta_players.csv", "README.md", "LICENSE"],
    },
    "hawkeye": {
        "label": "Hawk-Eye (seracio/hawkeye)",
        "patterns": ["misc/catalogue_all_matches_available.csv", "misc/player_ids.csv",
                     "data_dictionary.md", "ReadME.md"],
        "bulk": ["play_by_play", "ball_trajectory"],
    },
}

# Files the task table says must exist; anything absent is reported, not fatal.
REQUIRED_STATS = ["Overview", "ServeBasics", "ServeDirection", "ReturnOutcomes", "Rally",
                  "NetPoints", "KeyPointsServe", "KeyPointsReturn", "ShotTypes", "ShotDirection"]


def git(repo: Path, *args: str) -> str:
    out = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True)
    return out.stdout.strip()


def github_base(remote: str) -> str:
    return remote.removesuffix(".git").replace("git@github.com:", "https://github.com/")


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def csv_rows(path: Path) -> int | None:
    """Data rows (excluding header). csv module so quoted newlines are not double counted."""
    if path.suffix != ".csv":
        return None
    with path.open(newline="", encoding="utf-8", errors="replace") as f:
        return max(sum(1 for _ in csv.reader(f)) - 1, 0)


def describe(repo: Path, rel: str, base: str, commit: str) -> dict:
    path = repo / rel
    return {"file": f"{repo.name}/{rel}", "rows": csv_rows(path), "bytes": path.stat().st_size,
            "sha256": sha256(path), "url": f"{base}/blob/{commit}/{rel}"}


def main() -> int:
    today = dt.date.today().isoformat()
    lines = [f"# Data/raw manifest", "",
             f"Generated {today} by `src/s0_manifest.py`. No files were downloaded by this script: "
             "the three sources were already cloned with git; this records exactly which versions are on disk.",
             "", "Licence: MCP and Sackmann data CC BY-NC-SA 4.0 (Jeff Sackmann / Tennis Abstract); "
             "ATP/WTA matches via the Aneeshers/tennis-sackmann-archive mirror (original repos offline); "
             "Hawk-Eye via seracio/hawkeye.", ""]
    missing: list[str] = []
    summary = []

    for folder, spec in REPOS.items():
        repo = RAW / folder
        commit = git(repo, "rev-parse", "HEAD")
        remote = git(repo, "remote", "get-url", "origin")
        base = github_base(remote)
        commit_date = git(repo, "log", "-1", "--format=%cI")
        # .git mtime ~ when the clone was made locally; git does not store a download date.
        cloned = dt.datetime.fromtimestamp((repo / ".git").stat().st_mtime).isoformat(timespec="minutes")
        dirty = git(repo, "status", "--short", "--untracked-files=no")

        lines += [f"## {spec['label']}", "",
                  f"- Folder: `Data/raw/{folder}`", f"- Source: {base}",
                  f"- Commit: `{commit}` (commit date {commit_date})",
                  f"- Local clone time (from .git mtime, approximate download date): {cloned}",
                  f"- Local modifications to tracked files: {'none' if not dirty else 'YES — ' + dirty[:200]}", "",
                  "| file | rows | bytes | sha256 | source URL |", "|---|---:|---:|---|---|"]

        rels = sorted({p.relative_to(repo).as_posix() for pat in spec["patterns"] for p in repo.glob(pat)})
        for pat in spec["patterns"]:
            if not any(repo.glob(pat)):
                missing.append(f"{folder}/{pat}")
        for rel in rels:
            d = describe(repo, rel, base, commit)
            lines.append(f"| {d['file']} | {d['rows'] if d['rows'] is not None else ''} | {d['bytes']} | "
                         f"`{d['sha256']}` | {d['url']} |")
            summary.append(d)
        lines.append("")

        for sub in spec.get("bulk", []):
            files = sorted((repo / sub).glob("*.csv"))
            details = [describe(repo, f.relative_to(repo).as_posix(), base, commit) for f in files]
            out = RAW / "MANIFEST_hawkeye_files.csv"
            write_header = sub == spec["bulk"][0]
            with out.open("w" if write_header else "a", newline="") as f:
                w = csv.DictWriter(f, fieldnames=["file", "rows", "bytes", "sha256", "url"])
                if write_header:
                    w.writeheader()
                w.writerows(details)
            lines += [f"- `{sub}/`: {len(details)} files, {sum(d['rows'] or 0 for d in details):,} rows, "
                      f"{sum(d['bytes'] for d in details) / 1e6:,.1f} MB; per-file sha256 in "
                      "`Data/raw/MANIFEST_hawkeye_files.csv`"]
        lines.append("")

    for g in "mw":
        for name in REQUIRED_STATS:
            if not (RAW / "mcp" / f"charting-{g}-stats-{name}.csv").exists():
                missing.append(f"mcp/charting-{g}-stats-{name}.csv")

    lines += ["## Missing files", ""] + ([f"- {m}" for m in missing] or ["None."]) + [""]
    text = "\n".join(lines)
    (RAW / "MANIFEST.md").write_text(text)
    SHARED.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(RAW / "MANIFEST.md", SHARED / "DATA_MANIFEST.md")

    # Verification report
    print("=== S0 verification report ===")
    print(f"files described: {len(summary)}; missing: {len(missing)} {missing}")
    for name, expected in [("mcp/charting-m-matches.csv", 7566), ("mcp/charting-w-matches.csv", 4264),
                           ("hawkeye/misc/catalogue_all_matches_available.csv", 805),
                           ("sackmann/atp/atp_matches_2025.csv", 2944)]:
        got = next((d["rows"] for d in summary if d["file"] == name), None)
        print(f"{name}: rows {got} (expected {expected}) {'OK' if got == expected else 'DIFF'}")
    print(f"wrote {RAW / 'MANIFEST.md'} and {SHARED / 'DATA_MANIFEST.md'}")
    return 0 if not missing else 1


if __name__ == "__main__":
    sys.exit(main())
