"""Guard for the global refactor (fix.md, row 1): the website was restructured, but the numbers must not move.

    python src/check_refactor.py snapshot   # before the refactor: flatten every number in Data/processed
    python src/check_refactor.py compare    # after: every number must be identical, except the CI fields of the
                                            # four main-line figures whose CIs became cluster bootstraps
    python src/check_refactor.py snapshot fig1 / compare fig1   # a named baseline for a later revision

Why flatten to path -> value: it compares JSON and CSV the same way and names exactly which cell moved.
Baseline: Data/interim/refactor_baseline.json. CI comparison: Data/interim/ci_old_vs_new.csv.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROCESSED = ROOT / "Data" / "processed"
BASELINE = ROOT / "Data" / "interim" / "refactor_baseline.json"
CI_TABLE = ROOT / "Data" / "interim" / "ci_old_vs_new.csv"

# Main-line figures whose CIs change to a cluster bootstrap (fix.md ④). Only ci_* / *_wilson fields and the
# ci_method text may differ there. Chapter 5's ledger copies those CIs, so its ci fields may follow.
CI_FILES = {"ch1/he_angle_bins.json", "ch1/volley_win_rate.json", "ch2/rally_win_by_role.json",
            "ch2/shot_adjacency.json", "ch5/conclusion_ledger.json"}
# Last path segment: any *ci_low / *ci_high / ci / ci_method field (e.g. won_ci_low, server_ci_high, ci_method).
CI_KEY = re.compile(r"(^|[._])(ci_low|ci_high|ci_lo|ci_hi|ci|ci_method|lo|hi)(_wilson)?(\[\d+\])?$")


def flatten(obj, prefix: str = "") -> dict[str, object]:
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            out.update(flatten(v, f"{prefix}.{k}" if prefix else str(k)))
        return out
    if isinstance(obj, list):
        out = {}
        for i, v in enumerate(obj):
            out.update(flatten(v, f"{prefix}[{i}]"))
        return out
    return {prefix: obj}


def read_all() -> dict[str, object]:
    values: dict[str, object] = {}
    for p in sorted(PROCESSED.rglob("*")):
        rel = p.relative_to(PROCESSED).as_posix()
        if p.suffix == ".json":
            for k, v in flatten(json.loads(p.read_text())).items():
                values[f"{rel}::{k}"] = v
        elif p.suffix == ".csv":
            with p.open(newline="") as f:
                for i, row in enumerate(csv.DictReader(f)):
                    for k, v in row.items():
                        values[f"{rel}::[{i}].{k}"] = v
    return values


CI_PAIRS = ROOT / "Data" / "interim" / "ci_old_vs_new_by_cell.csv"
MAIN_CI_FILES = ["ch1/he_angle_bins.json", "ch1/volley_win_rate.json", "ch2/rally_win_by_role.json", "ch2/shot_adjacency.json"]


def ci_pairs() -> dict[str, list[float]]:
    """One row per interval: identifying fields, rate, Wilson CI, bootstrap CI, width ratio."""
    ratios: dict[str, list[float]] = {}
    with CI_PAIRS.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["file", "cell", "measure", "rate", "wilson_low", "wilson_high", "boot_low", "boot_high", "width_ratio"])
        for rel in MAIN_CI_FILES:
            data = json.loads((PROCESSED / rel).read_text())
            for key in ("rows", "cells", "balanced", "top_sequences"):
                for row in data.get(key, []):
                    ident = ";".join(f"{k}={row[k]}" for k in ("gender", "surface", "tier", "bin", "measure", "from", "to",
                                                                "setup", "reply", "finish") if k in row)
                    for lowk in [k for k in row if k.endswith("ci_low_wilson")]:
                        pre = lowk[: -len("ci_low_wilson")]
                        wl, wh, bl, bh = row[lowk], row[f"{pre}ci_high_wilson"], row.get(f"{pre}ci_low"), row.get(f"{pre}ci_high")
                        if None in (wl, wh, bl, bh):
                            continue
                        rate = row.get(f"{pre}rate", row.get("conversion", row.get("rate")))
                        ratio = (bh - bl) / (wh - wl) if wh > wl else float("nan")
                        w.writerow([rel, f"{key}:{ident}", pre.rstrip("_") or "rate", rate, wl, wh, bl, bh, round(ratio, 3)])
                        if ratio == ratio:
                            ratios.setdefault(rel, []).append(ratio)
    return ratios


def snapshot() -> int:
    values = read_all()
    BASELINE.write_text(json.dumps(values))
    print(f"Snapshot: {len(values):,} values from {PROCESSED} -> {BASELINE}")
    return 0


def compare() -> int:
    old = json.loads(BASELINE.read_text())
    new = read_all()
    changed, removed, ci_rows = [], [], []
    for key, v in old.items():
        if key not in new:
            removed.append(key)
            continue
        if new[key] == v:
            continue
        file, path = key.split("::", 1)
        if file in CI_FILES and CI_KEY.search(path):
            ci_rows.append((file, path, v, new[key]))
        else:
            changed.append((key, v, new[key]))
    added = [k for k in new if k not in old]
    added_bad = [k for k in added if not k.split("::", 1)[1].endswith(("_wilson",)) and "_wilson" not in k]

    # The CI tables belong to the global refactor; a named baseline (a later revision) leaves them alone.
    global_run = BASELINE.name == "refactor_baseline.json"
    if global_run:
        with CI_TABLE.open("w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["file", "field", "old", "new"])
            w.writerows(ci_rows)
    widths = ci_pairs() if global_run else {}

    print("=== Verification report: global refactor ===")
    print(f"values in baseline: {len(old):,}; now: {len(new):,}")
    print(f"unchanged: {len(old) - len(changed) - len(removed) - len(ci_rows):,}")
    print(f"CI fields changed (allowed, main-line figures only): {len(ci_rows):,} -> {CI_TABLE.relative_to(ROOT)}")
    print(f"added *_wilson fields: {len(added) - len(added_bad):,}")
    print(f"per-cell Wilson vs bootstrap table: {CI_PAIRS.relative_to(ROOT)}")
    for file, ratios in widths.items():
        r = sorted(ratios)
        print(f"   {file}: {len(r)} intervals; width bootstrap / Wilson median {r[len(r) // 2]:.2f} (min {r[0]:.2f}, max {r[-1]:.2f})")
    print(f"OTHER values changed (must be 0): {len(changed)}")
    for k, a, b in changed[:30]:
        print(f"   {k}: {a!r} -> {b!r}")
    print(f"removed (must be 0): {len(removed)}", *removed[:10], sep="\n   ")
    print(f"other added fields (review): {len(added_bad)}", *added_bad[:20], sep="\n   ")
    return 1 if changed or removed else 0


if __name__ == "__main__":
    # Optional second argument: a baseline name, so later revisions keep their own snapshot
    # (python src/check_refactor.py snapshot fig1 -> Data/interim/refactor_baseline_fig1.json).
    cmd = sys.argv[1] if len(sys.argv) > 1 else "compare"
    if len(sys.argv) > 2:
        BASELINE = BASELINE.with_name(f"refactor_baseline_{sys.argv[2]}.json")
    sys.exit(snapshot() if cmd == "snapshot" else compare())
