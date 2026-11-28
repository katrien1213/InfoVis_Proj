"""2.2 selection effect (fix.md 2.2 ③): do players come to the net when they already have the upper hand? (sample M)

MCP has no "who is in control" code, so two proxies from the shot codes, both about the opponent's ball that the
player hit the approach off (the shot just before it):
  prev_short      that ball was short: depth code 7 (inside the service boxes). Depth is coded on returns and, in
                  recent charts only, on rally shots, so this uses the shots whose previous ball has a depth code
                  ("in charted matches that code depth").
  prev_defensive  that ball was a slice, lob or drop shot (MCP categories slice / lob / drop).
  shot_index      where in the rally the shot came (1 = return), a rally-length proxy.
Compared groups, rally shots only (shot index >= 2, previous shot recorded):
  approach  shots coded as approach shots (MCP "+")
  baseline  every other groundstroke (non-approach drives): the shots a player hits from the back of the court
Each share is pooled over shots; CIs and the approach − baseline difference by match-level cluster bootstrap
(B = 1000, seed 42, src/cluster_boot.py), both groups from the same resampled matches.

Output: Data/processed/ch1/net_selection.json (+ .md)
Run:    python src/ch1_net_selection.py            (full sample)
        python src/ch1_net_selection.py --trial    (3 matches, output to Data/interim/trial/)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cluster_boot import METHOD as BOOT_METHOD, percentile_ci, replicate_ratios  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch1" / "net_selection.json"
TRIAL = "--trial" in sys.argv
if TRIAL:
    OUT = INTERIM / "trial" / "net_selection.json"

DEFENSIVE = {"slice", "lob", "drop"}
MEASURES = {"prev_short": "the opponent's previous ball was short (MCP depth 7)",
            "prev_defensive": "the opponent's previous ball was a slice, lob or drop shot",
            "shot_index": "shot number in the rally (1 = return)"}
GROUPS = {"approach": "approach shots (MCP +)", "baseline": "other groundstrokes (drives, not approaches)"}


def rally_shots(s: pd.DataFrame) -> pd.DataFrame:
    """Rally shots with the previous shot of the same point attached; group = approach / baseline / None."""
    s = s.loc[s["shot_idx"] >= 0].sort_values(["match_id", "Pt", "shot_idx"])
    g = s.groupby(["match_id", "Pt"], sort=False)
    s = s.assign(prev_idx=g["shot_idx"].shift(1), prev_depth=g["depth"].shift(1), prev_category=g["category"].shift(1))
    r = s.loc[(s["shot_idx"] >= 2) & (s["prev_idx"] == s["shot_idx"] - 1)].copy()
    approach = r["approach"].fillna(False).astype(bool)
    r["group"] = np.select([approach, ~approach & (r["category"] == "groundstroke")], ["approach", "baseline"], "")
    r = r.loc[r["group"] != ""]
    r["depth_coded"] = r["prev_depth"].notna() & r["prev_depth"].isin(["7", "8", "9"])
    r["prev_short"] = r["prev_depth"] == "7"
    r["prev_defensive"] = r["prev_category"].isin(DEFENSIVE)
    return r


def measure_block(r: pd.DataFrame, measure: str) -> dict:
    """Both groups and their difference for one measure, from one set of match resamples."""
    sub = r.loc[r["depth_coded"]] if measure == "prev_short" else r
    val = sub["shot_idx"].astype(float) if measure == "shot_index" else sub[measure].astype(float)
    agg = sub.assign(v=val).groupby(["match_id", "group"]).agg(k=("v", "sum"), n=("v", "size")).unstack("group", fill_value=0)
    cols = list(GROUPS)
    K = np.column_stack([agg["k"][c] if c in agg["k"] else np.zeros(len(agg)) for c in cols])
    N = np.column_stack([agg["n"][c] if c in agg["n"] else np.zeros(len(agg)) for c in cols])
    reps = replicate_ratios(K, N)
    est = K.sum(axis=0) / np.where(N.sum(axis=0) > 0, N.sum(axis=0), np.nan)
    lo, hi = percentile_ci(reps)
    dlo, dhi = percentile_ci(reps[:, 0] - reps[:, 1])
    out = {"measure": measure, "n_matches": int(len(agg)),
           "diff": round(float(est[0] - est[1]), 4), "diff_ci_low": round(float(dlo), 4), "diff_ci_high": round(float(dhi), 4)}
    for j, c in enumerate(cols):
        out[c] = {"n": int(N[:, j].sum()), "value": round(float(est[j]), 4), "ci_low": round(float(lo[j]), 4),
                  "ci_high": round(float(hi[j]), 4)}
    return out


def main() -> int:
    m = pd.read_csv(SHARED / "matches_mcp.csv", usecols=["match_id", "gender"])
    s = pd.read_parquet(INTERIM / "shots.parquet", columns=["match_id", "Pt", "shot_idx", "category", "depth", "approach"])
    if TRIAL:
        s = s.loc[s["match_id"].isin(sorted(s["match_id"].unique())[:3])]
    r = rally_shots(s).merge(m, on="match_id", how="left")

    rows = []
    for g in ("all", "M", "W"):
        sub = r if g == "all" else r.loc[r["gender"] == g]
        for meas in MEASURES:
            rows.append({"gender": g} | measure_block(sub, meas))
    a = {(x["gender"], x["measure"]): x for x in rows}
    sh, df = a[("all", "prev_short")], a[("all", "prev_defensive")]
    summary = (f"In charted matches, players came to the net off a short ball {sh['approach']['value']:.0%} of the time, against "
               f"{sh['baseline']['value']:.0%} for their other groundstrokes (matches that code depth), and off a slice, lob or "
               f"drop {df['approach']['value']:.0%} of the time against {df['baseline']['value']:.0%}: net points mostly start "
               f"from balls that already favour the player who comes in.")
    data = {"summary": summary,
            "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                     "matches": int(r["match_id"].nunique()),
                     "matches_coding_rally_depth": int(r.loc[r["depth_coded"], "match_id"].nunique()),
                     "groups": GROUPS, "measures": MEASURES,
                     "proxy_note": "MCP does not code who is in control; these are proxies from the opponent's previous ball",
                     "ci_method": BOOT_METHOD, "diff": "approach − baseline, same bootstrap replicates",
                     "generated_by": "src/ch1_net_selection.py"},
            "rows": rows}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))

    print("=== 2.2 net selection verification report ===")
    print(f"rally shots used {len(r):,} (approach {int((r['group'] == 'approach').sum()):,}, baseline {int((r['group'] == 'baseline').sum()):,}); "
          f"matches {r['match_id'].nunique()}, coding rally depth {data['meta']['matches_coding_rally_depth']}; gender missing {int(r['gender'].isna().sum())}")
    for x in rows:
        ap, bl = x["approach"], x["baseline"]
        print(f"  [{x['gender']:3s}] {x['measure']:14s} approach {ap['value']:.3f} [{ap['ci_low']:.3f}, {ap['ci_high']:.3f}] (n {ap['n']:,}) | "
              f"baseline {bl['value']:.3f} [{bl['ci_low']:.3f}, {bl['ci_high']:.3f}] (n {bl['n']:,}) | diff {x['diff']:+.3f} "
              f"[{x['diff_ci_low']:+.3f}, {x['diff_ci_high']:+.3f}]")
    print("summary:", summary)
    print(f"-> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
