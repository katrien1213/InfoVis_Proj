"""3.1a data: player profiles on six serve / return / shot-making indicators (sample M).

From MCP stats-Overview (set Total), pooled counts (ratio of sums):
  first_in    first_in / serve_pts                      1st serves in
  first_won   first_won / first_in                      1st-serve points won
  second_won  second_won / (serve_pts − first_in)       2nd-serve points won
  return_won  return_pts_won / return_pts               return points won
  winners     winners / points played                   (MCP winners include aces and unreturnables)
  unforced    unforced / points played                  (includes double faults) — REVERSED in percentiles
Percentiles are within gender. Players need >= 5 charted matches. Tiers pool ranked
player-matches; their values are placed on the players' percentile scale.
Composite index (per player-match, for rank_vs_index.csv) = mean of the six percentiles,
computed within gender over all player-matches.

points_won_gap (added for 5.1): share of all points won, Top 10 vs outside the top 100 (M, W, pooled).

Outputs: Data/processed/ch3/radar.json, rank_vs_index.csv (+ .md each)
Run:     python src/ch3_profiles.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_net_rate import TIERS, cluster_bootstrap, player_rank, tier_of  # noqa: E402
from ch1_repeat_placement import wilson  # noqa: E402
from ch2_diversity_winrate import corr as pearson_spearman, match_bootstrap  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch3"

INDICATORS = {  # key: (label, numerator column, denominator column, reversed)
    "first_in": ("1st serves in", "first_in", "serve_pts", False),
    "first_won": ("1st-serve points won", "first_won", "first_in", False),
    "second_won": ("2nd-serve points won", "second_won", "second_pts", False),
    "return_won": ("Return points won", "return_pts_won", "return_pts", False),
    "winners": ("Winners per point played", "winners", "points", False),
    "unforced": ("Unforced errors per point (reversed)", "unforced", "points", True),
}
MIN_MATCHES, B, SEED = 5, 1000, 42


def percentile(value: float, reference: np.ndarray, reverse: bool = False) -> float:
    """Mid-rank percentile of value within reference (0–100); reversed: 100 = lowest value."""
    ref = np.asarray(reference, dtype=float)
    p = 100 * ((ref < value).sum() + 0.5 * (ref == value).sum()) / len(ref)
    return 100 - p if reverse else p


def load() -> pd.DataFrame:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    ov = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-Overview.csv") for g in "mw"])
    ov = ov.loc[ov["match_id"].isin(m["match_id"]) & (ov["set"] == "Total")].copy()
    ov["second_pts"] = ov["serve_pts"] - ov["first_in"]
    ov["points"] = ov["serve_pts"] + ov["return_pts"]
    ov = ov.merge(m[["match_id", "gender", "surface", "year", "tournament", "round", "winner", "loser",
                     "winner_rank", "loser_rank"]], on="match_id")
    ov["rank"] = player_rank(ov)
    ov["tier"] = ov["rank"].map(tier_of)
    return ov


def rates(df: pd.DataFrame) -> dict:
    return {k: df[num].sum() / df[den].sum() for k, (_, num, den, _) in INDICATORS.items()}


def points_won_gap(pm: pd.DataFrame, rng: np.random.Generator) -> list[dict]:
    """Share of all points won (serve + return), Top 10 vs outside the top 100, by gender and pooled.

    Added for Chapter 5.1. Uses its own generator so the older tier / correlation CIs keep their exact draws.
    CI: cluster bootstrap resampling players within each tier independently (B draws), ratio of sums.
    """
    won = pm["first_won"] + pm["second_won"] + pm["return_pts_won"]
    pts = pm["serve_pts"] + pm["return_pts"]
    pm = pm.assign(_won=won, _pts=pts)
    out = []
    for g in ("M", "W", "all"):
        part = pm if g == "all" else pm.loc[pm["gender"] == g]
        rows, boots = {}, {}
        for t in ("Top 10", ">100"):
            # Player within gender, so a man and a woman with the same name stay separate clusters.
            byp = part.loc[part["tier"] == t].groupby(["gender", "player"])[["_won", "_pts"]].sum()
            w, n = byp["_won"].to_numpy(float), byp["_pts"].to_numpy(float)
            idx = rng.integers(0, len(w), size=(B, len(w)))
            boots[t] = w[idx].sum(axis=1) / n[idx].sum(axis=1)
            rows[t] = {"rate": round(w.sum() / n.sum(), 4), "won": int(w.sum()), "points": int(n.sum()),
                       "n_players": int(len(w)), "n_player_matches": int((part["tier"] == t).sum())}
        diff = boots["Top 10"] - boots[">100"]
        lo, hi = np.percentile(diff, [2.5, 97.5])
        out.append({"gender": g, "top10": rows["Top 10"], "outside100": rows[">100"],
                    "diff_pp": round(100 * (rows["Top 10"]["rate"] - rows[">100"]["rate"]), 2),
                    "ci_low_pp": round(100 * lo, 2), "ci_high_pp": round(100 * hi, 2)})
    return out


def main() -> int:
    rng = np.random.default_rng(SEED)
    pm = load()

    # ---- player-match percentiles and composite index (within gender, over all player-matches)
    for k, (_, num, den, rev) in INDICATORS.items():
        pm[f"rate_{k}"] = pm[num] / pm[den]
    for k, (_, _, _, rev) in INDICATORS.items():
        pm[f"pct_{k}"] = np.nan
        for g, grp in pm.groupby("gender"):
            ref = grp[f"rate_{k}"].dropna().to_numpy()
            pm.loc[grp.index, f"pct_{k}"] = [percentile(v, ref, rev) if pd.notna(v) else np.nan for v in grp[f"rate_{k}"]]
    pm["index"] = pm[[f"pct_{k}" for k in INDICATORS]].mean(axis=1)

    # ---- players (>= 5 matches): pooled rates, Wilson CIs, percentiles among players of the gender
    players = []
    ref_rates = {}
    counts = pm.groupby(["gender", "player"]).size()
    eligible = counts[counts >= MIN_MATCHES].index
    pooled = {key: rates(pm.loc[(pm["gender"] == key[0]) & (pm["player"] == key[1])]) for key in eligible}
    for g in ("M", "W"):
        keys = [k for k in eligible if k[0] == g]
        ref_rates[g] = {k: np.array([pooled[p][k] for p in keys]) for k in INDICATORS}
    for (g, name) in eligible:
        part = pm.loc[(pm["gender"] == g) & (pm["player"] == name)]
        vals = {}
        for k, (label, num, den, rev) in INDICATORS.items():
            n, x = int(part[den].sum()), int(part[num].sum())
            lo, hi = wilson(x, n)
            vals[k] = {"rate": round(x / n, 4), "count": x, "of": n, "ci_low": round(lo, 4), "ci_high": round(hi, 4),
                       "pct": round(percentile(x / n, ref_rates[g][k], rev), 1)}
        players.append({"player": name, "gender": g, "n_matches": int(len(part)),
                        "median_rank": float(part["rank"].median()) if part["rank"].notna().any() else None,
                        "values": vals, "composite": round(float(np.mean([v["pct"] for v in vals.values()])), 1)})
    players.sort(key=lambda p: (p["gender"], -p["n_matches"]))

    # ---- tiers: pooled, cluster bootstrap by player, placed on the players' percentile scale
    tiers = []
    for g in ("M", "W"):
        for t in TIERS:
            part = pm.loc[(pm["gender"] == g) & (pm["tier"] == t)]
            byp = part.groupby("player")
            vals = {}
            for k, (label, num, den, rev) in INDICATORS.items():
                nums, dens = byp[num].sum().to_numpy(float), byp[den].sum().to_numpy(float)
                idx = rng.integers(0, len(nums), size=(B, len(nums)))
                boot = nums[idx].sum(axis=1) / dens[idx].sum(axis=1)
                lo, hi = np.percentile(boot, [2.5, 97.5])
                rate = nums.sum() / dens.sum()
                vals[k] = {"rate": round(rate, 4), "ci_low": round(lo, 4), "ci_high": round(hi, 4),
                           "pct": round(percentile(rate, ref_rates[g][k], rev), 1)}
            idx_lo, idx_hi = cluster_bootstrap(part["index"].to_numpy(), part["player"].to_numpy(), rng)
            tiers.append({"gender": g, "tier": t, "n_player_matches": int(len(part)), "n_players": int(part["player"].nunique()),
                          "values": vals, "mean_index": round(float(part["index"].mean()), 1),
                          "index_ci_low": round(idx_lo, 1), "index_ci_high": round(idx_hi, 1)})

    # ---- rank vs index correlation (Spearman; matches resampled)
    corr = []
    for g in ("M", "W"):
        part = pm.loc[(pm["gender"] == g) & pm["rank"].notna()]
        x, y = np.log(part["rank"].to_numpy()), part["index"].to_numpy()
        r, rho = pearson_spearman(x, y)
        (rlo, rhi), (plo, phi) = match_bootstrap(x, y, part["match_id"].to_numpy(), rng)
        corr.append({"gender": g, "n": int(len(part)), "rho": round(rho, 3), "rho_ci_low": round(float(plo), 3),
                     "rho_ci_high": round(float(phi), 3)})

    gap = points_won_gap(pm, np.random.default_rng(SEED))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pm["match_label"] = pm["year"].astype(str) + " " + pm["tournament"] + " " + pm["round"]
    cols = ["match_id", "match_label", "player", "gender", "surface", "rank", "tier", "index"] + \
           [f"rate_{k}" for k in INDICATORS] + [f"pct_{k}" for k in INDICATORS]
    pm[cols].round(4).to_csv(OUT_DIR / "rank_vs_index.csv", index=False)

    tm = {(t["gender"], t["tier"]): t for t in tiers}
    cm = {c["gender"]: c for c in corr}
    summary = (f"On a composite of six serve, return and shot-making percentiles, top-10 men averaged "
               f"{tm[('M', 'Top 10')]['mean_index']:.0f} and men outside the top 100 {tm[('M', '>100')]['mean_index']:.0f} "
               f"(women {tm[('W', 'Top 10')]['mean_index']:.0f} vs {tm[('W', '>100')]['mean_index']:.0f}); the index fell "
               f"with rank (Spearman ρ = {cm['M']['rho']:.2f} men, {cm['W']['rho']:.2f} women, rank on a log scale).")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "player_matches": int(len(pm)), "min_matches": MIN_MATCHES,
                 "players": {g: int(sum(1 for p in players if p["gender"] == g)) for g in ("M", "W")},
                 "percentiles": "within gender; players: among players with ≥ 5 matches; composite index: among all player-matches",
                 "notes": "winners include aces and unreturnable serves; unforced errors include double faults (MCP Overview)",
                 "ci_method": "players: Wilson 95% on pooled counts; tiers: cluster bootstrap 95% resampling players "
                              f"(B = {B}, seed {SEED}); ρ: bootstrap resampling matches",
                 "generated_by": "src/ch3_profiles.py"},
        "indicators": [{"key": k, "label": v[0], "reversed": v[3]} for k, v in INDICATORS.items()],
        "tiers_order": TIERS, "players": players, "tiers": tiers, "rank_index_correlation": corr,
        "points_won_gap": gap,
    }
    (OUT_DIR / "radar.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 3.1a profiles verification report ===")
    rr = pm[[f"rate_{k}" for k in INDICATORS]]
    print("player-match indicator ranges:\n" + rr.describe().loc[["min", "50%", "max"]].round(3).to_string())
    print(f"players ≥ {MIN_MATCHES} matches: {data['meta']['players']}; matches aggregated per player: "
          f"{min(p['n_matches'] for p in players)}–{max(p['n_matches'] for p in players)}")
    pr = pd.DataFrame([{k: p["values"][k]["rate"] for k in INDICATORS} | {"gender": p["gender"]} for p in players])
    print("player-level ranges:\n" + pr.groupby("gender").agg(["min", "max"]).round(3).to_string())
    print("tiers n:", {(t['gender'], t['tier']): t['n_player_matches'] for t in tiers})
    print("tier mean index:", {(t['gender'], t['tier']): t['mean_index'] for t in tiers})
    print("rank–index ρ:", corr)
    for r in gap:
        print(f"points won, Top 10 vs >100 [{r['gender']}]: {r['top10']['rate']:.4f} (n players {r['top10']['n_players']}) vs "
              f"{r['outside100']['rate']:.4f} (n players {r['outside100']['n_players']}) = {r['diff_pp']:+.2f} pp "
              f"[{r['ci_low_pp']:+.2f}, {r['ci_high_pp']:+.2f}]")
    print(f"index missing {int(pm['index'].isna().sum())}; percentile range [{pm['pct_first_in'].min():.1f}, {pm['pct_first_in'].max():.1f}]")
    print("summary:", summary)
    for f in ("radar.json", "rank_vs_index.csv"):
        print(f"{f}: {(OUT_DIR / f).stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
