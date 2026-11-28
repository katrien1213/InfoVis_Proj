"""2.2a data: do higher-ranked players use a more varied mix of shots? (sample M)

Overlap check of MCP stats-ShotTypes rows (re-verified below): the single-letter rows
F B R S V Z O P U Y L M H I J K T are the leaves (one per MCP shot code); every other row is
an exact sum of leaves (Fside, Bside, Fgs, Bgs, Gs, Sl, Vo, Ov, Dr, Lo, Hv, Sw, Base, Net).
Type distribution uses 10 exclusive categories: FH drive F, BH drive B, FH slice R, BH slice S,
Volley Vo (V+Z), Overhead Ov (O+P), Drop Dr (U+Y), Lob Lo (L+M), Half-volley Hv (H+I),
Swinging volley Sw (J+K); trick shots T are dropped. Direction distribution: 5 categories from
stats-ShotDirection row Total (= F + B + S): crosscourt, down the middle, down the line,
inside-out, inside-in. Diversity = mean of the two normalised Shannon entropies (each 0–1).

Outputs: Data/processed/ch2/diversity_by_tier.json, diversity_player_match.csv (+ .md each)
Run:     python src/ch2_diversity.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_net_rate import TIERS, cluster_bootstrap, player_rank, tier_of  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch2"

LEAVES = list("FBRSVZOPUYLMHIJKT")
AGGREGATES = {"Fside": "FRVOULHJ", "Bside": "BSZPYMIK", "Fgs": "FR", "Bgs": "BS", "Gs": "FB", "Sl": "RS", "Vo": "VZ",
              "Ov": "OP", "Dr": "UY", "Lo": "LM", "Hv": "HI", "Sw": "JK", "Base": "FBRSUYLM", "Net": "VZOPHIJK"}
TYPES = {"FH drive": "F", "BH drive": "B", "FH slice": "R", "BH slice": "S", "Volley": "VZ", "Overhead": "OP",
         "Drop shot": "UY", "Lob": "LM", "Half-volley": "HI", "Swinging volley": "JK"}
DIRECTIONS = {"Crosscourt": "crosscourt", "Down the middle": "down_middle", "Down the line": "down_the_line",
              "Inside-out": "inside_out", "Inside-in": "inside_in"}
INDICES = {"combined": "diversity", "type": "H_type", "direction": "H_dir"}
B, SEED, MASK_N, BIN_W = 1000, 42, 30, 0.02


def normalized_entropy(counts: np.ndarray) -> float:
    """Shannon entropy of the shares divided by ln(K): 1 = all K categories equally used, 0 = one category."""
    counts = np.asarray(counts, dtype=float)
    total = counts.sum()
    if total == 0:
        return np.nan
    p = counts[counts > 0] / total
    return float(-(p * np.log(p)).sum() / np.log(len(counts)))


def overlap_report(types: pd.DataFrame) -> dict:
    """Share of player-matches where each aggregate row equals the sum of its leaves."""
    out = {}
    for row, leaves in AGGREGATES.items():
        if row in types:
            out[row] = round(float((types[row] == types[list(leaves)].sum(axis=1)).mean()), 4)
    out["leaves/Total (mean)"] = round(float((types[LEAVES].sum(axis=1) / types["Total"]).mean()), 4)
    return out


def player_match_table(m: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    ids = set(m["match_id"])
    t = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-ShotTypes.csv") for g in "mw"])
    t = t.loc[t["match_id"].isin(ids)].pivot_table(index=["match_id", "player"], columns="row", values="shots", fill_value=0)
    for c in LEAVES + list(AGGREGATES) + ["Total"]:
        if c not in t:
            t[c] = 0
    checks = overlap_report(t)
    type_counts = pd.DataFrame({k: t[list(v)].sum(axis=1) for k, v in TYPES.items()})

    d = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-ShotDirection.csv") for g in "mw"])
    d = d.loc[d["match_id"].isin(ids) & (d["row"] == "Total")].set_index(["match_id", "player"])
    dir_counts = d[list(DIRECTIONS.values())].rename(columns={v: k for k, v in DIRECTIONS.items()})

    pm = pd.DataFrame({"shots_total": t["Total"], "shots_type": type_counts.sum(axis=1)})
    pm["coverage"] = pm["shots_type"] / pm["Total"] if "Total" in pm else pm["shots_type"] / t["Total"]
    pm["H_type"] = [normalized_entropy(r) for r in type_counts.to_numpy()]
    pm = pm.join(dir_counts.sum(axis=1).rename("shots_dir"), how="left")
    pm["H_dir"] = pd.Series([normalized_entropy(r) for r in dir_counts.to_numpy()], index=dir_counts.index).reindex(pm.index)
    pm["diversity"] = pm[["H_type", "H_dir"]].mean(axis=1, skipna=False)
    pm = pm.reset_index().merge(m[["match_id", "gender", "surface", "winner", "loser", "winner_rank", "loser_rank"]], on="match_id")
    pm["rank"] = player_rank(pm)
    pm["tier"] = pm["rank"].map(tier_of)
    checks["player_matches"] = len(pm)
    checks["missing_direction"] = int(pm["H_dir"].isna().sum())
    return pm, checks


def summarise(pm: pd.DataFrame, rng: np.random.Generator) -> tuple[list[dict], dict]:
    ranked = pm.dropna(subset=["tier", "diversity"])
    edges = {}
    for key, col in INDICES.items():
        lo = np.floor(ranked[col].min() / BIN_W) * BIN_W
        hi = np.ceil(ranked[col].max() / BIN_W) * BIN_W
        edges[key] = [round(float(e), 2) for e in np.arange(lo, hi + BIN_W / 2, BIN_W)]
    cells = []
    for key, col in INDICES.items():
        e = np.array(edges[key])
        for g in ("all", "M", "W"):
            for s in ("all", "Hard", "Clay", "Grass"):
                f = ranked.loc[((ranked["gender"] == g) | (g == "all")) & ((ranked["surface"] == s) | (s == "all"))]
                for t in TIERS:
                    c = f.loc[f["tier"] == t]
                    v = c[col].to_numpy()
                    n = len(v)
                    lo, hi = cluster_bootstrap(v, c["player"].to_numpy(), rng) if n else (None, None)
                    hist = np.histogram(v, bins=e)[0] if n else np.zeros(len(e) - 1, int)
                    cells.append({"index": key, "gender": g, "surface": s, "tier": t, "n": n,
                                  "n_players": int(c["player"].nunique()),
                                  "mean": round(float(v.mean()), 4) if n else None,
                                  "ci_low": round(lo, 4) if n else None, "ci_high": round(hi, 4) if n else None,
                                  "median": round(float(np.median(v)), 4) if n else None,
                                  "q1": round(float(np.quantile(v, 0.25)), 4) if n else None,
                                  "q3": round(float(np.quantile(v, 0.75)), 4) if n else None,
                                  "counts": [int(x) for x in hist],
                                  "shares": [round(float(x) / n, 4) if n else 0 for x in hist],
                                  "masked": n < MASK_N})
    return cells, edges


def main() -> int:
    rng = np.random.default_rng(SEED)
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    pm, checks = player_match_table(m)
    cells, edges = summarise(pm, rng)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_cols = ["match_id", "player", "gender", "surface", "rank", "tier", "shots_total", "shots_type", "shots_dir",
                "coverage", "H_type", "H_dir", "diversity"]
    pm[out_cols].round(4).to_csv(OUT_DIR / "diversity_player_match.csv", index=False)

    c = {(x["index"], x["gender"], x["surface"], x["tier"]): x for x in cells}
    # Per gender: tiers differ in their men/women mix, so a pooled mean would be confounded.
    def part(g: str, name: str) -> str:
        top, low = c[("combined", g, "all", "Top 10")], c[("combined", g, "all", ">100")]
        return (f"{name} {top['mean']:.3f} (95% CI {top['ci_low']:.3f}–{top['ci_high']:.3f}) in the top 10 vs "
                f"{low['mean']:.3f} ({low['ci_low']:.3f}–{low['ci_high']:.3f}) outside the top 100")
    summary = f"Mean diversity index in charted matches: {part('M', 'men')}; {part('W', 'women')}."
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(pm["match_id"].nunique()), "player_matches": int(len(pm)),
                 "player_matches_ranked": int(pm["tier"].notna().sum()),
                 "type_categories": list(TYPES), "direction_categories": list(DIRECTIONS),
                 "index_definition": "normalised Shannon entropy (−Σ p ln p / ln K): type K = 10, direction K = 5; "
                                     "combined = mean of the two",
                 "overlap_check": checks,
                 "ci_method": f"cluster bootstrap 95% resampling players (B = {B}, seed {SEED})",
                 "generated_by": "src/ch2_diversity.py"},
        "tiers": TIERS, "edges": edges, "cells": cells,
    }
    (OUT_DIR / "diversity_by_tier.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 2.2a diversity verification report ===")
    print(f"overlap identities (share of player-matches exact): {checks}")
    print(f"coverage of the 10 type categories / ShotTypes Total: mean {pm['coverage'].mean():.4f}, min {pm['coverage'].min():.4f}")
    print(f"entropy ranges: type [{pm['H_type'].min():.3f}, {pm['H_type'].max():.3f}], "
          f"direction [{pm['H_dir'].min():.3f}, {pm['H_dir'].max():.3f}]")
    df = pd.DataFrame(cells)
    v = df.loc[(df["gender"] != "all") & (df["surface"] == "all")]
    print("mean by tier (surface all):")
    print(v.pivot_table(index=["index", "tier"], columns="gender", values=["n", "mean"]).reindex(TIERS, level=1).round(3).to_string())
    print(f"masked cells: {int(df['masked'].sum())} of {len(df)}; unranked player-matches {int(pm['tier'].isna().sum())}")
    print("summary:", summary)
    for p in ("diversity_by_tier.json", "diversity_player_match.csv"):
        print(f"{p}: {(OUT_DIR / p).stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
