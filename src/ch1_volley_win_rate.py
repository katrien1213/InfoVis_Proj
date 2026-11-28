"""1.2b data: how often are net points and volleys won? (sample M)

Version ① from MCP stats-NetPoints: points won / points played at the net, for the row
'NetPoints' (all net points) and the row 'Approach' (points with an approach shot).
Version ② from the S2 shot parse: points in which the player hit at least one volley-type
shot — MCP codes v/z (volley), h/i (half-volley), j/k (swinging volley), stop volleys
included; overheads (o/p) excluded because MCP codes them as a separate shot type. Won =
MCP's PtWinner is that player.
Rates are pooled per cell (Σ won / Σ points); 95% CIs by match-level cluster bootstrap
(src/cluster_boot.py; the earlier Wilson bounds are kept as ci_*_wilson). Rank tiers as in 1.2a.

Output: Data/processed/ch1/volley_win_rate.json (+ .md)
Run:    python src/ch1_volley_win_rate.py           (full sample)
        python src/ch1_volley_win_rate.py --trial   (3 matches, output to Data/interim/trial/)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_net_rate import TIERS, player_rank, tier_of  # noqa: E402
from ch1_repeat_placement import wilson  # noqa: E402
from cluster_boot import METHOD as BOOT_METHOD, ratio_ci  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch1" / "volley_win_rate.json"
TRIAL = "--trial" in sys.argv
if TRIAL:   # dry run on 3 matches before the full run (CLAUDE.md)
    OUT = INTERIM / "trial" / "volley_win_rate.json"

VOLLEY_CODES = set("vzhijk")
MEASURES = {"net": "Net points (NetPoints row)", "approach": "Approach points (Approach row)",
            "volley": "Points with a volley (parsed shots)"}
MASK_N = 30


def volley_points(shots: pd.DataFrame, points: pd.DataFrame) -> pd.DataFrame:
    """Per (match_id, player): points with >= 1 volley-type shot by that player, and how many were won."""
    v = shots.loc[(shots["shot_idx"] > 0) & shots["stroke"].isin(VOLLEY_CODES), ["match_id", "Pt", "hitter", "hitter_name"]]
    v = v.drop_duplicates(["match_id", "Pt", "hitter"]).merge(points[["match_id", "Pt", "PtWinner"]], on=["match_id", "Pt"])
    v["won"] = v["hitter"] == v["PtWinner"]
    return (v.groupby(["match_id", "hitter_name"]).agg(volley_pts=("won", "size"), volley_won=("won", "sum"))
            .reset_index().rename(columns={"hitter_name": "player"}))


def player_matches() -> tuple[pd.DataFrame, dict]:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    ids = set(m["match_id"])
    ov = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-Overview.csv") for g in "mw"])
    pm = ov.loc[ov["match_id"].isin(ids) & (ov["set"] == "Total"), ["match_id", "player"]]
    net = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-NetPoints.csv") for g in "mw"])
    net = net.loc[net["match_id"].isin(ids)]
    for row, name in (("NetPoints", "net"), ("Approach", "approach")):
        r = net.loc[net["row"] == row, ["match_id", "player", "net_pts", "pts_won"]]
        pm = pm.merge(r.rename(columns={"net_pts": f"{name}_pts", "pts_won": f"{name}_won"}), on=["match_id", "player"], how="left")
    shots = pd.read_parquet(INTERIM / "shots.parquet", columns=["match_id", "Pt", "shot_idx", "hitter", "hitter_name", "stroke"])
    points = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "PtWinner"])
    pm = pm.merge(volley_points(shots, points), on=["match_id", "player"], how="left")
    # A missing row means no such points for that player: 0 in pooled sums.
    cols = ["net_pts", "net_won", "approach_pts", "approach_won", "volley_pts", "volley_won"]
    pm[cols] = pm[cols].fillna(0).astype(int)
    pm = pm.merge(m[["match_id", "gender", "surface", "winner", "loser", "winner_rank", "loser_rank"]], on="match_id")
    pm["rank"] = player_rank(pm)
    pm["tier"] = pm["rank"].map(tier_of)
    checks = {"netpoints_rows_unmatched": int(len(net.loc[net["row"] == "NetPoints"].merge(
        pm[["match_id", "player"]], on=["match_id", "player"], how="left", indicator=True).query("_merge == 'left_only'"))),
        "table_net_pts": int(net.loc[net["row"] == "NetPoints", "net_pts"].sum()),
        "table_approach_pts": int(net.loc[net["row"] == "Approach", "net_pts"].sum())}
    return pm, checks


def cell(base: dict, part: pd.DataFrame, measure: str) -> dict:
    n, k = int(part[f"{measure}_pts"].sum()), int(part[f"{measure}_won"].sum())
    lo, hi = wilson(k, n)
    # Both players of a match are resampled together: the cluster is the match (fix.md ④).
    blo, bhi = ratio_ci(part[f"{measure}_won"], part[f"{measure}_pts"], part["match_id"]) if n else (None, None)
    r4 = lambda v: round(v, 4) if v is not None else None
    return base | {"measure": measure, "n_points": n, "won": k, "rate": round(k / n, 4) if n else None,
                   "ci_low": r4(blo), "ci_high": r4(bhi),
                   "ci_low_wilson": round(lo, 4) if n else None, "ci_high_wilson": round(hi, 4) if n else None,
                   "n_player_matches": int((part[f"{measure}_pts"] > 0).sum()), "masked": n < MASK_N}


def main() -> int:
    pm, checks = player_matches()
    if TRIAL:
        pm = pm.loc[pm["match_id"].isin(pm["match_id"].drop_duplicates().head(3))]
        OUT.parent.mkdir(parents=True, exist_ok=True)
    ranked = pm.dropna(subset=["tier"])
    cells = []
    for g in ("all", "M", "W"):
        for s in ("all", "Hard", "Clay", "Grass"):
            facet = ranked.loc[((ranked["gender"] == g) | (g == "all")) & ((ranked["surface"] == s) | (s == "all"))]
            for t in TIERS + ["All ranked"]:
                part = facet if t == "All ranked" else facet.loc[facet["tier"] == t]
                for meas in MEASURES:
                    cells.append(cell({"gender": g, "surface": s, "tier": t}, part, meas))

    c = {(x["gender"], x["surface"], x["tier"], x["measure"]): x for x in cells}
    a = lambda meas: c[("all", "all", "All ranked", meas)]
    summary = (f"In charted matches, players won {a('net')['rate']:.0%} of the points they played at the net and "
               f"{a('approach')['rate']:.0%} of approach points, but only {a('volley')['rate']:.0%} of points in which "
               f"they hit a volley.")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(pm["match_id"].nunique()), "player_matches_ranked": int(len(ranked)),
                 "unranked_player_matches": int(pm["tier"].isna().sum()),
                 "volley_rule": "points with ≥ 1 shot coded v/z (volley), h/i (half-volley) or j/k (swinging volley), "
                                "stop volleys included; overheads (o/p) excluded; won = MCP PtWinner",
                 "ci_method": BOOT_METHOD,
                 "ci_method_wilson": "ci_*_wilson: Wilson 95% on pooled points (before the switch to the match bootstrap)",
                 "generated_by": "src/ch1_volley_win_rate.py"},
        "measures": MEASURES, "tiers": TIERS + ["All ranked"],
        "cells": cells,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))

    print("=== 1.2b volley win rate verification report ===")
    print(f"checks: {checks}")
    print(f"player-matches {len(pm):,}; ranked {len(ranked):,}")
    # ① reconciliation: all player-matches reproduce the table; ranked cells reproduce the ranked subset.
    print(f"net pts: all player-matches {pm['net_pts'].sum():,} vs table {checks['table_net_pts']:,}; "
          f"approach {pm['approach_pts'].sum():,} vs {checks['table_approach_pts']:,}")
    print(f"ranked all-cell net pts {a('net')['n_points']:,} == ranked sum {ranked['net_pts'].sum():,}: "
          f"{a('net')['n_points'] == ranked['net_pts'].sum()}")
    over = pm.loc[pm["volley_pts"] > pm["net_pts"]]
    print(f"player-matches with more volley points than net points: {len(over)} of {len(pm)} "
          f"({len(over) / len(pm):.1%}) — net points come from MCP's own definition")
    df = pd.DataFrame(cells)
    print("rates (all surfaces):")
    print(df.loc[df["surface"] == "all"].pivot_table(index=["gender", "tier"], columns="measure", values="rate").to_string())
    print(f"masked cells: {int(df['masked'].sum())} of {len(df)}")
    top = df.loc[(df["gender"] == "all") & (df["surface"] == "all") & (df["tier"] == "All ranked")]
    print("CI (all ranked): Wilson -> match bootstrap")
    for _, r in top.iterrows():
        print(f"  {r['measure']:>9} {r['rate']:.3f} [{r['ci_low_wilson']:.3f}, {r['ci_high_wilson']:.3f}] -> [{r['ci_low']:.3f}, {r['ci_high']:.3f}]")
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
