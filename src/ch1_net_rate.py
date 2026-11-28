"""1.2a data: do higher-ranked players come to the net more often? (sample M)

Unit: player-match. net rate = net_pts / (serve_pts + return_pts), from MCP stats-NetPoints
(row 'NetPoints') and stats-Overview (set 'Total'). Rank = the player's own rank at the event
from matches_mcp (S1), matched by name to winner/loser — never by position.
Tiers: Top 10, 11–50, 51–100, >100. Mean per cell with a cluster bootstrap 95% CI that resamples matches
(fix.md 2.2 ④: the book's main-line figures resample matches), B = 1000, seed 42. The earlier interval, which
resampled players, is kept as ci_low_player / ci_high_player.

Output: Data/processed/ch1/net_rate_by_tier.json (+ .md)
Run:    python src/ch1_net_rate.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch1" / "net_rate_by_tier.json"

TIERS = ["Top 10", "11–50", "51–100", ">100"]
B, SEED, MASK_N = 1000, 42, 30
NET_CATEGORIES = {"volley", "half_volley", "swinging_volley", "overhead"}


def tier_of(rank: float) -> str | None:
    if pd.isna(rank):
        return None
    return TIERS[0] if rank <= 10 else TIERS[1] if rank <= 50 else TIERS[2] if rank <= 100 else TIERS[3]


def player_rank(df: pd.DataFrame) -> pd.Series:
    """Rank of `player` in its match: winner_rank or loser_rank by name match."""
    return pd.Series(np.where(df["player"] == df["winner"], df["winner_rank"],
                              np.where(df["player"] == df["loser"], df["loser_rank"], np.nan)), index=df.index)


def cluster_bootstrap(rates: np.ndarray, players: np.ndarray, rng: np.random.Generator) -> tuple[float, float]:
    """95% percentile CI of the mean, resampling clusters (players, or matches: all rows of a cluster move together)."""
    codes, uniq = pd.factorize(players)
    sums = np.bincount(codes, weights=rates)
    counts = np.bincount(codes).astype(float)
    idx = rng.integers(0, len(uniq), size=(B, len(uniq)))
    boot = sums[idx].sum(axis=1) / counts[idx].sum(axis=1)
    lo, hi = np.percentile(boot, [2.5, 97.5])
    return float(lo), float(hi)


def load_player_matches() -> tuple[pd.DataFrame, dict]:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    ids = set(m["match_id"])
    ov = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-Overview.csv") for g in "mw"])
    ov = ov.loc[ov["match_id"].isin(ids) & (ov["set"] == "Total"), ["match_id", "player", "serve_pts", "return_pts"]]
    net = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-NetPoints.csv") for g in "mw"])
    net = net.loc[net["match_id"].isin(ids) & (net["row"] == "NetPoints"), ["match_id", "player", "net_pts", "pts_won"]]
    pm = ov.merge(net, on=["match_id", "player"], how="left")

    # A missing NetPoints row: impute 0 only if the parsed shots show no net play at all.
    missing = pm.loc[pm["net_pts"].isna(), ["match_id", "player"]]
    shots = pd.read_parquet(INTERIM / "shots.parquet",
                            columns=["match_id", "hitter_name", "category", "net_pos", "approach", "serve_and_volley"])
    netty = shots.loc[shots["category"].isin(NET_CATEGORIES) | (shots["net_pos"] == "net") | shots["approach"]
                      | shots["serve_and_volley"].fillna(False)]
    netty_keys = set(zip(netty["match_id"], netty["hitter_name"]))
    imputable = [(r.match_id, r.player) for r in missing.itertuples() if (r.match_id, r.player) not in netty_keys]
    imp = pd.Series([(a, b) in set(imputable) for a, b in zip(pm["match_id"], pm["player"])], index=pm.index)
    pm.loc[imp, ["net_pts", "pts_won"]] = 0
    checks = {"overview_rows": len(ov), "netpoints_rows": len(net), "missing_netpoints": len(missing),
              "imputed_zero": len(imputable), "dropped_missing": len(missing) - len(imputable),
              "matches_without_overview": len(ids - set(ov["match_id"]))}
    pm = pm.dropna(subset=["net_pts"])

    pm = pm.merge(m[["match_id", "gender", "surface", "year", "tournament", "round", "winner", "loser",
                     "winner_rank", "loser_rank"]], on="match_id", how="left")
    pm["rank"] = player_rank(pm)
    pm["tier"] = pm["rank"].map(tier_of)
    pm["denominator"] = pm["serve_pts"] + pm["return_pts"]
    checks["zero_denominators"] = int((pm["denominator"] == 0).sum())
    pm = pm.loc[pm["denominator"] > 0]
    pm["rate"] = pm["net_pts"] / pm["denominator"]
    return pm, checks


def main() -> int:
    rng, rng_m = np.random.default_rng(SEED), np.random.default_rng(SEED)
    pm, checks = load_player_matches()
    ranked = pm.dropna(subset=["tier"])

    cells, excluded = [], []
    for g in ("all", "M", "W"):
        for s in ("all", "Hard", "Clay", "Grass"):
            facet = pm.loc[((pm["gender"] == g) | (g == "all")) & ((pm["surface"] == s) | (s == "all"))]
            excluded.append({"gender": g, "surface": s, "player_matches": int(len(facet)),
                             "unranked": int(facet["tier"].isna().sum())})
            for t in TIERS:
                c = facet.loc[facet["tier"] == t]
                n = len(c)
                lo_p, hi_p = cluster_bootstrap(c["rate"].to_numpy(), c["player"].to_numpy(), rng) if n else (None, None)
                # Separate generator, so the player-level interval above stays exactly as before.
                lo, hi = cluster_bootstrap(c["rate"].to_numpy(), c["match_id"].to_numpy(), rng_m) if n else (None, None)
                cells.append({"gender": g, "surface": s, "tier": t, "n": int(n), "n_players": int(c["player"].nunique()),
                              "mean": round(float(c["rate"].mean()), 4) if n else None,
                              "median": round(float(c["rate"].median()), 4) if n else None,
                              "ci_low": round(lo, 4) if n else None, "ci_high": round(hi, 4) if n else None,
                              "ci_low_player": round(lo_p, 4) if n else None, "ci_high_player": round(hi_p, 4) if n else None,
                              "masked": n < MASK_N})

    points = [{"gender": r.gender, "surface": r.surface, "tier": r.tier, "rank": int(r.rank), "player": r.player,
               "match": f"{r.year} {r.tournament} {r.round}", "net_pts": int(r.net_pts), "points": int(r.denominator),
               "rate": round(float(r.rate), 4)} for r in ranked.itertuples()]

    c = {(x["gender"], x["surface"], x["tier"]): x for x in cells}
    summary = (f"In charted matches, top-10 men came to the net on {c[('M', 'all', 'Top 10')]['mean']:.0%} of points "
               f"and men ranked outside the top 100 on {c[('M', 'all', '>100')]['mean']:.0%}; for women the figures were "
               f"{c[('W', 'all', 'Top 10')]['mean']:.0%} and {c[('W', 'all', '>100')]['mean']:.0%}.")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(pm["match_id"].nunique()), "player_matches": int(len(pm)),
                 "player_matches_ranked": int(len(ranked)),
                 "rate_definition": "net points / (serve points + return points), per player-match (MCP NetPoints row 'NetPoints')",
                 "rank": "player's ATP/WTA rank at the event (Sackmann, via matches_mcp)",
                 "ci_method": f"cluster bootstrap 95% resampling matches (B = {B}, seed {SEED})",
                 "ci_method_player": "ci_*_player: the earlier interval, resampling players",
                 "imputed_zero": checks["imputed_zero"], "generated_by": "src/ch1_net_rate.py"},
        "tiers": TIERS,
        "cells": cells,
        "excluded": excluded,
        "points": points,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 1.2a net rate verification report ===")
    print(f"checks: {checks}")
    print(f"player-matches {len(pm):,} in {pm['match_id'].nunique()} matches; ranked {len(ranked):,}; unranked {int(pm['tier'].isna().sum())}")
    print(f"rank mapped by name for ranked matches: {int(pm['rank'].notna().sum())}; rate range [{pm['rate'].min():.3f}, {pm['rate'].max():.3f}]")
    df = pd.DataFrame(cells)
    print("n per cell (surface = all):")
    print(df.loc[df["surface"] == "all"].pivot(index="tier", columns="gender", values="n").reindex(TIERS).to_string())
    print("mean per cell (surface = all):")
    print(df.loc[df["surface"] == "all"].pivot(index="tier", columns="gender", values="mean").reindex(TIERS).to_string())
    print(f"masked cells: {int(df['masked'].sum())} of {len(df)} -> "
          f"{df.loc[df['masked'], ['gender', 'surface', 'tier', 'n']].values.tolist()}")
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
