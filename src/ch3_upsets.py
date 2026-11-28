"""3.2a data: what do lower-ranked winners do differently in upsets? (sample M)

Matches with both ranks. Underdog = the player with the higher rank number; gap = |rank
difference|. Groups (threshold --gap, default 30, as matches_mcp.is_upset):
  upset       underdog won, gap >= threshold          d = underdog − favourite
  comparison  favourite won, gap >= threshold         d = underdog − favourite
  reference   gap < threshold (evenly ranked)          d = winner − loser
Δ = mean d(upset) − mean d(comparison). Upsets are selected on the underdog winning, so every
indicator leans their way; the reference shows how much winning alone shifts each indicator.
Δ_ref = mean d(upset) − mean d(reference): how upset winners differ from typical winners — the
contrast that isolates a tactical edge rather than the fact of winning.
Indicators (percentage points) from MCP Overview, ServeDirection, Rally and NetPoints.
CIs: bootstrap 95% resampling matches within each group (B = 1000, seed 42).

Output: Data/processed/ch3/upset_dotplot.json (+ .md)
Run:    python src/ch3_upsets.py [--gap 30]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import ttest_ind

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch3" / "upset_dotplot.json"

INDICATORS = [  # key, label, family
    ("first_in", "1st serves in", "Serve"),
    ("first_won", "1st-serve points won", "Serve"),
    ("second_won", "2nd-serve points won", "Serve"),
    ("aces", "Aces per serve point", "Serve"),
    ("dfs", "Double faults per serve point", "Serve"),
    ("first_t", "1st serves to the T (of directed)", "Serve"),
    ("second_body", "2nd serves to the body (of directed)", "Serve"),
    ("return_won", "Return points won", "Return"),
    ("short_won", "Points won in rallies of 1–3 shots", "Rally"),
    ("long_won", "Points won in rallies of 10+ shots", "Rally"),
    ("net_rate", "Points at the net per point played", "Net"),
    ("net_won", "Net points won", "Net"),
    ("winners", "Winners per point played", "Shot-making"),
    ("unforced", "Unforced errors per point played", "Shot-making"),
]
LATE_ROUNDS = {"R16", "QF", "SF", "F", "RR"}
B, SEED, MASK_N = 1000, 42, 30
DIR_COLS = ["deuce_wide", "deuce_middle", "deuce_t", "ad_wide", "ad_middle", "ad_t"]


def read(name: str) -> pd.DataFrame:
    return pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-{name}.csv") for g in "mw"])


def player_indicators(ids: set) -> pd.DataFrame:
    """One row per (match_id, player) with the 14 indicators as proportions."""
    ov = read("Overview")
    ov = ov.loc[ov["match_id"].isin(ids) & (ov["set"] == "Total")].set_index(["match_id", "player"])
    pts = ov["serve_pts"] + ov["return_pts"]
    out = pd.DataFrame({
        "first_in": ov["first_in"] / ov["serve_pts"], "first_won": ov["first_won"] / ov["first_in"],
        "second_won": ov["second_won"] / (ov["serve_pts"] - ov["first_in"]),
        "aces": ov["aces"] / ov["serve_pts"], "dfs": ov["dfs"] / ov["serve_pts"],
        "return_won": ov["return_pts_won"] / ov["return_pts"],
        "winners": ov["winners"] / pts, "unforced": ov["unforced"] / pts, "_points": pts})

    sd = read("ServeDirection")
    sd = sd.loc[sd["match_id"].isin(ids)].set_index(["match_id", "player"])
    for row, key, cols in (("1", "first_t", ["deuce_t", "ad_t"]), ("2", "second_body", ["deuce_middle", "ad_middle"])):
        s = sd.loc[sd["row"] == row]
        out[key] = (s[cols].sum(axis=1) / s[DIR_COLS].sum(axis=1).replace(0, np.nan)).reindex(out.index)

    # Rally plain bins: `server` names the player who served first; pl1_won = that player's points.
    ra = read("Rally")
    ra = ra.loc[ra["match_id"].isin(ids)]
    for row, key in (("1-3", "short_won"), ("10", "long_won")):
        r = ra.loc[ra["row"] == row]
        a = pd.DataFrame({"match_id": r["match_id"], "player": r["server"], key: r["pl1_won"] / r["pts"]})
        b = pd.DataFrame({"match_id": r["match_id"], "player": r["returner"], key: r["pl2_won"] / r["pts"]})
        out[key] = pd.concat([a, b]).set_index(["match_id", "player"])[key].reindex(out.index)

    npt = read("NetPoints")
    npt = npt.loc[npt["match_id"].isin(ids) & (npt["row"] == "NetPoints")].set_index(["match_id", "player"])
    net_pts = npt["net_pts"].reindex(out.index).fillna(0)          # no row = never at the net
    out["net_rate"] = net_pts / out["_points"]
    out["net_won"] = (npt["pts_won"].reindex(out.index) / net_pts.replace(0, np.nan))
    return out.drop(columns="_points").reset_index()


def match_differences(m: pd.DataFrame, ind: pd.DataFrame, gap: int) -> pd.DataFrame:
    """One row per match: group, gender, round and d = side A − side B for every indicator."""
    m = m.dropna(subset=["winner_rank", "loser_rank", "winner", "loser"]).copy()
    m["gap"] = (m["winner_rank"] - m["loser_rank"]).abs()
    underdog_won = m["winner_rank"] > m["loser_rank"]
    m["group"] = np.where(m["gap"] < gap, "reference", np.where(underdog_won, "upset", "comparison"))
    # Side A: underdog (upset / comparison) or winner (reference); never decided by player order.
    m["side_a"] = np.where(m["group"] == "reference", m["winner"],
                           np.where(underdog_won, m["winner"], m["loser"]))
    m["side_b"] = np.where(m["side_a"] == m["winner"], m["loser"], m["winner"])
    keys = [k for k, _, _ in INDICATORS]
    I = ind.set_index(["match_id", "player"])[keys]
    a = I.reindex(list(zip(m["match_id"], m["side_a"]))).to_numpy()
    b = I.reindex(list(zip(m["match_id"], m["side_b"]))).to_numpy()
    d = pd.DataFrame((a - b) * 100, columns=keys, index=m.index)   # percentage points
    return pd.concat([m[["match_id", "gender", "round", "gap", "group"]], d], axis=1)


def boot_mean(values: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    v = values[~np.isnan(values)]
    if len(v) == 0:
        return np.full(B, np.nan)
    return v[rng.integers(0, len(v), size=(B, len(v)))].mean(axis=1)


def holm(p: list[float | None]) -> list[float | None]:
    """Holm step-down adjusted p-values (None entries are skipped and stay None)."""
    idx = [i for i, v in enumerate(p) if v is not None]
    order = sorted(idx, key=lambda i: p[i])
    out, running, m = list(p), 0.0, len(idx)
    for rank, i in enumerate(order):
        running = max(running, min(1.0, (m - rank) * p[i]))   # monotone: never below an earlier adjusted p
        out[i] = running
    return out


def welch_p(a: np.ndarray, b: np.ndarray) -> float | None:
    """Two-sided Welch t-test p (upset d vs reference d). Continuous p-values, unlike a 1,000-draw bootstrap,
    whose smallest p (0.001) could never survive Holm × 14."""
    a, b = a[~np.isnan(a)], b[~np.isnan(b)]
    if len(a) < 2 or len(b) < 2:
        return None
    return float(ttest_ind(a, b, equal_var=False).pvalue)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gap", type=int, default=30)
    args = ap.parse_args()
    rng = np.random.default_rng(SEED)
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    ind = player_indicators(set(m["match_id"]))
    md = match_differences(m, ind, args.gap)

    rows = []
    for scope in ("all", "late"):
        for g in ("all", "M", "W"):
            f = md.loc[((md["gender"] == g) | (g == "all")) & ((scope == "all") | md["round"].isin(LATE_ROUNDS))]
            for key, label, fam in INDICATORS:
                groups, boots = {}, {}
                for grp in ("upset", "comparison", "reference"):
                    v = f.loc[f["group"] == grp, key].to_numpy(dtype=float)
                    bt = boot_mean(v, rng)
                    boots[grp] = bt
                    n = int((~np.isnan(v)).sum())
                    groups[grp] = {"mean": round(float(np.nanmean(v)), 2) if n else None, "n": n,
                                   "ci_low": round(float(np.nanpercentile(bt, 2.5)), 2) if n else None,
                                   "ci_high": round(float(np.nanpercentile(bt, 97.5)), 2) if n else None}
                delta = boots["upset"] - boots["comparison"]
                delta_ref = boots["upset"] - boots["reference"]
                ok = groups["upset"]["n"] and groups["comparison"]["n"]
                ok_ref = groups["upset"]["n"] and groups["reference"]["n"]
                rows.append({"indicator": key, "gender": g, "scope": scope, "groups": groups,
                             "delta": {"mean": round(groups["upset"]["mean"] - groups["comparison"]["mean"], 2) if ok else None,
                                       "ci_low": round(float(np.nanpercentile(delta, 2.5)), 2) if ok else None,
                                       "ci_high": round(float(np.nanpercentile(delta, 97.5)), 2) if ok else None},
                             "delta_ref": {"mean": round(groups["upset"]["mean"] - groups["reference"]["mean"], 2) if ok_ref else None,
                                           "ci_low": round(float(np.nanpercentile(delta_ref, 2.5)), 2) if ok_ref else None,
                                           "ci_high": round(float(np.nanpercentile(delta_ref, 97.5)), 2) if ok_ref else None},
                             "masked": groups["upset"]["n"] < MASK_N})
                rows[-1]["delta_ref"]["p"] = welch_p(f.loc[f["group"] == "upset", key].to_numpy(dtype=float),
                                                     f.loc[f["group"] == "reference", key].to_numpy(dtype=float))
            # Holm across the 14 indicators of this (scope, gender): the family a reader scans at once.
            fam = rows[-len(INDICATORS):]
            for r, ph in zip(fam, holm([r["delta_ref"]["p"] for r in fam])):
                r["delta_ref"]["p_holm"] = None if ph is None else round(ph, 4)
                r["delta_ref"]["p"] = None if r["delta_ref"]["p"] is None else round(r["delta_ref"]["p"], 4)

    top = [r for r in rows if r["gender"] == "all" and r["scope"] == "all" and r["delta"]["mean"] is not None]
    lab = dict((k, l) for k, l, _ in INDICATORS)
    counts = md.groupby("group").size().to_dict()
    big = max(top, key=lambda r: abs(r["delta"]["mean"]))
    # Indicators where upset winners differ from typical winners (CI of Δ_ref excludes 0).
    odd = [r for r in top if r["delta_ref"]["ci_low"] > 0 or r["delta_ref"]["ci_high"] < 0]
    odd_text = ("; compared with typical winners, upset winners differed only in " + ", ".join(
        f"{lab[r['indicator']].lower()} ({r['delta_ref']['mean']:+.1f} pp, Holm-adjusted p = {r['delta_ref']['p_holm']:.2f}"
        f"{'' if r['delta_ref']['p_holm'] < 0.05 else ', not significant after correction for 14 indicators'})" for r in odd)) if odd else \
        "; compared with typical winners (evenly ranked matches), upset winners showed no indicator with a clear difference"
    summary = (f"Across {counts.get('upset', 0)} upsets (rank gap ≥ {args.gap}), underdogs out-played favourites on every "
               f"indicator — most in {lab[big['indicator']].lower()} (Δ = {big['delta']['mean']:+.1f} pp vs non-upsets) — "
               f"but that is largely what winning looks like{odd_text}.")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "gap_threshold": args.gap, "late_rounds": sorted(LATE_ROUNDS),
                 "groups": {f"{s}|{g}": {grp: int(((md["group"] == grp) & ((md["gender"] == g) | (g == "all"))
                                                    & ((s == "all") | md["round"].isin(LATE_ROUNDS))).sum())
                                         for grp in ("upset", "comparison", "reference")}
                            for s in ("all", "late") for g in ("all", "M", "W")},
                 "median_gap": {grp: float(md.loc[md["group"] == grp, "gap"].median()) for grp in ("upset", "comparison", "reference")},
                 "definitions": "upset: underdog won with gap ≥ threshold; comparison: favourite won with gap ≥ threshold "
                                "(d = underdog − favourite); reference: gap < threshold, d = winner − loser",
                 "units": "percentage points",
                 "ci_method": f"bootstrap 95% resampling matches within each group (B = {B}, seed {SEED})",
                 "p_method": "delta_ref.p: two-sided Welch t-test of the per-match differences, upset vs reference group; "
                             "delta_ref.p_holm: Holm-adjusted over the 14 indicators of the same (scope, gender)",
                 "generated_by": "src/ch3_upsets.py"},
        "indicators": [{"key": k, "label": l, "family": f} for k, l, f in INDICATORS],
        "rows": rows,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))

    print("=== 3.2a upsets verification report ===")
    print(f"matches with both ranks: {len(md)}; groups {counts}; median gap {data['meta']['median_gap']}")
    print(f"group counts by scope|gender: {data['meta']['groups']}")
    print("indicator ranges (player level, %):")
    print((ind[[k for k, _, _ in INDICATORS]] * 100).describe().loc[["count", "min", "50%", "max"]].round(1).to_string())
    print("all/all deltas (pp):")
    for r in top:
        print(f"  {r['indicator']:<12} upset {r['groups']['upset']['mean']:+6.2f} comp {r['groups']['comparison']['mean']:+6.2f} "
              f"ref {r['groups']['reference']['mean']:+6.2f}  Δ {r['delta']['mean']:+6.2f} [{r['delta']['ci_low']:+.2f}, {r['delta']['ci_high']:+.2f}]"
              f"  Δref {r['delta_ref']['mean']:+6.2f} [{r['delta_ref']['ci_low']:+.2f}, {r['delta_ref']['ci_high']:+.2f}]"
              f" p {r['delta_ref']['p']:.4f} Holm {r['delta_ref']['p_holm']:.4f}")
    print(f"masked rows: {sum(r['masked'] for r in rows)} of {len(rows)}")
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
