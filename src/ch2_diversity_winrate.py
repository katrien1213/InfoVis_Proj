"""2.2c data: is tactical variety associated with winning more points? (sample M)

Row = player-match: diversity index from 2.2a (diversity_player_match.csv) and the share of
points won from MCP stats-Overview (set Total): (first_won + second_won + return_pts_won) /
(serve_pts + return_pts). The two players' shares in a match sum to 1, so every CI comes from a
bootstrap that resamples matches (both rows move together), B = 1000, seed 42.

Views
  raw              diversity vs points-won share
  rank_controlled  partial correlation: residuals of both after OLS on [1, ln own rank,
                   ln opponent rank, women dummy] (ranked rows only). The spec asks to control for
                   rank; opponent rank is included because points won depends on the opponent.
  within_match     one row per match: diversity difference vs points-won difference between the
                   two players (opponent held fixed). Also the share of matches in which the more
                   diverse player won more points (match bootstrap CI; Wilson kept as *_wilson).

LOESS (fix.md 2.3 ③): a local-linear tricube smoother per view (raw, rank_controlled) × gender × surface,
with a 95% band from resampling matches. It is computed here, not in the browser, because the front end
only draws (CLAUDE.md). numpy only: statsmodels is not a project dependency.

Outputs: Data/processed/ch2/diversity_vs_winrate.csv, diversity_vs_winrate_summary.json (+ .md)
Run:     python src/ch2_diversity_winrate.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import rankdata

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402
from cluster_boot import METHOD as BOOT_METHOD, flag_ci  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch2"
B, SEED, MASK_N = 1000, 42, 30
SPAN, GRID_N = 0.6, 40   # LOESS: share of points in each local window; grid points drawn


def loess_fit(x: np.ndarray, y: np.ndarray, grid: np.ndarray, span: float = SPAN) -> np.ndarray:
    """Local-linear LOESS with tricube weights, evaluated at `grid` (no robustness iterations).

    Each grid point uses its ceil(span·n) nearest x values; a weighted straight line through them gives the
    fitted value. Closed-form weighted least squares, vectorised over the grid.
    """
    n = len(x)
    k = max(int(np.ceil(span * n)), 3)
    d = np.abs(grid[:, None] - x[None, :])                       # grid × n
    h = np.partition(d, k - 1, axis=1)[:, k - 1:k]               # distance to the k-th neighbour
    h = np.where(h > 0, h, 1e-12)
    w = np.clip(1 - (d / h) ** 3, 0, None) ** 3
    s0, s1, s2 = w.sum(1), (w * x).sum(1), (w * x * x).sum(1)
    t0, t1 = (w * y).sum(1), (w * x * y).sum(1)
    den = s0 * s2 - s1 ** 2
    slope = np.where(np.abs(den) > 1e-15, (s0 * t1 - s1 * t0) / np.where(den == 0, 1, den), 0.0)
    return (t0 - slope * s1) / s0 + slope * grid


def loess_band(x: np.ndarray, y: np.ndarray, clusters: np.ndarray, b: int = B, seed: int = SEED) -> dict:
    """LOESS curve on a grid over the central 95% of x, plus a 95% band from resampling matches.

    The grid stops at the 2.5th/97.5th percentiles because a local fit at the extremes rests on a handful of
    points and its band would dominate the picture. Its own generator, so other CIs do not shift.
    """
    grid = np.linspace(*np.percentile(x, [2.5, 97.5]), GRID_N)
    fit = loess_fit(x, y, grid)
    codes, uniq = pd.factorize(clusters)
    members = [np.flatnonzero(codes == j) for j in range(len(uniq))]
    rng = np.random.default_rng(seed)
    reps = np.empty((b, GRID_N))
    for i in range(b):
        idx = np.concatenate([members[j] for j in rng.integers(0, len(uniq), len(uniq))])
        reps[i] = loess_fit(x[idx], y[idx], grid)
    lo, hi = np.nanpercentile(reps, [2.5, 97.5], axis=0)
    r4 = lambda a: [round(float(v), 5) for v in a]  # noqa: E731
    return {"x": r4(grid), "y": r4(fit), "ci_low": r4(lo), "ci_high": r4(hi)}


def residualize(y: np.ndarray, X: np.ndarray) -> np.ndarray:
    """OLS residuals of y on X (X includes the intercept column)."""
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    return y - X @ beta


def corr(x: np.ndarray, y: np.ndarray) -> tuple[float, float]:
    """(Pearson r, Spearman rho)."""
    if len(x) < 3:
        return (np.nan, np.nan)
    r = np.corrcoef(x, y)[0, 1]
    rho = np.corrcoef(rankdata(x), rankdata(y))[0, 1]
    return float(r), float(rho)


def match_bootstrap(x: np.ndarray, y: np.ndarray, clusters: np.ndarray, rng: np.random.Generator):
    """95% CIs of r and rho, resampling clusters (matches) with all their rows."""
    codes, uniq = pd.factorize(clusters)
    members = [np.flatnonzero(codes == k) for k in range(len(uniq))]
    rs, rhos = [], []
    for _ in range(B):
        pick = rng.integers(0, len(uniq), len(uniq))
        idx = np.concatenate([members[k] for k in pick])
        r, rho = corr(x[idx], y[idx])
        rs.append(r)
        rhos.append(rho)
    return np.nanpercentile(rs, [2.5, 97.5]), np.nanpercentile(rhos, [2.5, 97.5])


def build_rows() -> pd.DataFrame:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    d = pd.read_csv(OUT_DIR / "diversity_player_match.csv")
    ov = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-Overview.csv") for g in "mw"])
    ov = ov.loc[ov["match_id"].isin(m["match_id"]) & (ov["set"] == "Total")]
    ov = ov.assign(points_won=ov["first_won"] + ov["second_won"] + ov["return_pts_won"],
                   points_total=ov["serve_pts"] + ov["return_pts"])[["match_id", "player", "points_won", "points_total"]]
    r = d.merge(ov, on=["match_id", "player"], how="left")
    r["win_share"] = r["points_won"] / r["points_total"]
    mm = m.set_index("match_id")
    r["opponent"] = [mm.loc[mid, "player2"] if p == mm.loc[mid, "player1"] else mm.loc[mid, "player1"]
                     for mid, p in zip(r["match_id"], r["player"])]
    opp = r[["match_id", "player", "rank"]].rename(columns={"player": "opponent", "rank": "opp_rank"})
    r = r.merge(opp, on=["match_id", "opponent"], how="left")
    r["won_match"] = [p == mm.loc[mid, "winner"] if pd.notna(mm.loc[mid, "winner"]) else None
                      for mid, p in zip(r["match_id"], r["player"])]
    r["match_label"] = [f"{mm.loc[mid, 'year']} {mm.loc[mid, 'tournament']} {mm.loc[mid, 'round']}" for mid in r["match_id"]]
    r["is_player1"] = [p == mm.loc[mid, "player1"] for mid, p in zip(r["match_id"], r["player"])]
    return r


def add_residuals(r: pd.DataFrame) -> pd.DataFrame:
    ok = r.dropna(subset=["diversity", "rank", "opp_rank"]).copy()
    X = np.column_stack([np.ones(len(ok)), np.log(ok["rank"]), np.log(ok["opp_rank"]), (ok["gender"] == "W").astype(float)])
    ok["resid_win"] = residualize(ok["win_share"].to_numpy(), X)
    ok["resid_div"] = residualize(ok["diversity"].to_numpy(), X)
    return r.merge(ok[["match_id", "player", "resid_win", "resid_div"]], on=["match_id", "player"], how="left")


def within_match(r: pd.DataFrame) -> pd.DataFrame:
    """One row per match, oriented from the more diverse player's side."""
    ok = r.dropna(subset=["diversity"])
    a = ok.loc[ok["is_player1"]].set_index("match_id")
    b = ok.loc[~ok["is_player1"]].set_index("match_id")
    j = a.merge(b, left_index=True, right_index=True, suffixes=("_1", "_2"), how="inner")
    w = pd.DataFrame({"match_id": j.index, "gender": j["gender_1"], "surface": j["surface_1"],
                      "match_label": j["match_label_1"],
                      "div_diff_p1": j["diversity_1"] - j["diversity_2"], "win_diff_p1": j["win_share_1"] - j["win_share_2"]})
    # Orientation for display only (statistics use the unoriented player1 − player2 values).
    flip = w["div_diff_p1"] < 0
    w["more_diverse"] = np.where(flip, j["player_2"], j["player_1"])
    w["less_diverse"] = np.where(flip, j["player_1"], j["player_2"])
    w["div_gap"] = w["div_diff_p1"].abs()
    w["win_diff_more_diverse"] = np.where(flip, -w["win_diff_p1"], w["win_diff_p1"])
    w["more_diverse_won_match"] = np.where(flip, j["won_match_2"], j["won_match_1"])
    return w.reset_index(drop=True)


def ols_line(x: np.ndarray, y: np.ndarray) -> dict:
    slope, intercept = np.polyfit(x, y, 1)
    return {"slope": round(float(slope), 4), "intercept": round(float(intercept), 4)}


def main() -> int:
    rng = np.random.default_rng(SEED)
    r = add_residuals(build_rows())
    w = within_match(r)

    views = {"raw": (r.dropna(subset=["diversity"]), "diversity", "win_share"),
             "rank_controlled": (r.dropna(subset=["resid_div"]), "resid_div", "resid_win"),
             "within_match": (w, "div_diff_p1", "win_diff_p1")}
    stats = []
    for view, (df, xc, yc) in views.items():
        for g in ("all", "M", "W"):
            for s in ("all", "Hard", "Clay", "Grass"):
                f = df.loc[((df["gender"] == g) | (g == "all")) & ((df["surface"] == s) | (s == "all"))]
                x, y = f[xc].to_numpy(), f[yc].to_numpy()
                rr, rho = corr(x, y)
                (rlo, rhi), (plo, phi) = match_bootstrap(x, y, f["match_id"].to_numpy(), rng)
                row = {"view": view, "gender": g, "surface": s, "n": int(len(f)), "n_matches": int(f["match_id"].nunique()),
                       "r": round(rr, 4), "r_ci_low": round(float(rlo), 4), "r_ci_high": round(float(rhi), 4),
                       "rho": round(rho, 4), "rho_ci_low": round(float(plo), 4), "rho_ci_high": round(float(phi), 4),
                       "masked": len(f) < MASK_N}
                if view == "within_match":
                    more = f["win_diff_more_diverse"] > 0
                    k = int(more.sum())
                    # One row per match, so resampling matches is the natural unit (fix.md 2.3 ②); Wilson kept for comparison.
                    lo, hi = flag_ci(more, f["match_id"])
                    wlo, whi = wilson(k, len(f))
                    row.update({"more_diverse_won_more_points": round(k / len(f), 4), "concordance_k": k,
                                "concordance_ci_low": round(lo, 4), "concordance_ci_high": round(hi, 4),
                                "concordance_ci_low_wilson": round(wlo, 4), "concordance_ci_high_wilson": round(whi, 4)})
                else:
                    row["line"] = ols_line(x, y)
                stats.append(row)

    loess = []
    for view in ("raw", "rank_controlled"):
        df, xc, yc = views[view]
        for g in ("all", "M", "W"):
            for s in ("all", "Hard", "Clay", "Grass"):
                f = df.loc[((df["gender"] == g) | (g == "all")) & ((df["surface"] == s) | (s == "all"))]
                row = {"view": view, "gender": g, "surface": s, "n": int(len(f)), "masked": len(f) < MASK_N}
                if len(f) >= MASK_N:
                    row |= loess_band(f[xc].to_numpy(), f[yc].to_numpy(), f["match_id"].to_numpy())
                loess.append(row)

    out_cols = ["match_id", "match_label", "player", "opponent", "gender", "surface", "rank", "opp_rank", "tier",
                "H_type", "H_dir", "diversity", "points_won", "points_total", "win_share", "won_match", "resid_div", "resid_win"]
    # Lowercase booleans: d3.autoType in the browser only parses "true"/"false".
    js_bool = lambda col: col.map({True: "true", False: "false"})
    r_out = r[out_cols].round(5).assign(won_match=lambda d: js_bool(d["won_match"]))
    r_out.to_csv(OUT_DIR / "diversity_vs_winrate.csv", index=False)
    w.round(5).assign(more_diverse_won_match=lambda d: js_bool(d["more_diverse_won_match"])).to_csv(
        OUT_DIR / "diversity_vs_winrate_matches.csv", index=False)

    st = {(x["view"], x["gender"], x["surface"]): x for x in stats}
    a, c, wm = st[("raw", "all", "all")], st[("rank_controlled", "all", "all")], st[("within_match", "all", "all")]
    summary = (f"In charted matches, diversity and the share of points won were barely related (r = {a['r']:.2f}, 95% CI "
               f"{a['r_ci_low']:.2f} to {a['r_ci_high']:.2f}); controlling for both players' ranks gave r = {c['r']:.2f} "
               f"({c['r_ci_low']:.2f} to {c['r_ci_high']:.2f}), and the more diverse player won more points in "
               f"{wm['more_diverse_won_more_points']:.0%} of matches ({wm['concordance_ci_low']:.0%} to "
               f"{wm['concordance_ci_high']:.0%}) — variety may follow from being pushed "
               f"onto the defensive rather than cause winning.")
    unranked = r.loc[r["rank"].isna(), ["match_id", "player"]]
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "player_matches": int(len(r)), "with_diversity": int(r["diversity"].notna().sum()),
                 "ranked_with_opponent_rank": int(r["resid_div"].notna().sum()), "matches_within": int(len(w)),
                 "win_share": "(first_won + second_won + return_pts_won) / (serve_pts + return_pts), MCP Overview (Total)",
                 "diversity": "combined index from 2.2a (mean of normalised entropies of 10 shot types and 5 directions)",
                 "controls": "OLS on [1, ln own rank, ln opponent rank, women dummy]; residuals of both variables (partial correlation)",
                 "ci_method": f"bootstrap 95% resampling matches (B = {B}, seed {SEED}); concordance: {BOOT_METHOD}; "
                              "concordance_ci_*_wilson: the earlier Wilson interval",
                 "loess": f"local-linear tricube LOESS, span {SPAN}, {GRID_N} grid points over the 2.5th–97.5th percentile "
                          f"of x; band = 95% percentile interval over {B} match resamples (seed {SEED})",
                 "excluded": {"no_diversity": int(r["diversity"].isna().sum()),
                              "unranked_player_matches": int(len(unranked)),
                              "rank_controlled_needs_both_ranks": int(r["diversity"].notna().sum() - r["resid_div"].notna().sum()),
                              "unranked_list": unranked.to_dict("records")},
                 "generated_by": "src/ch2_diversity_winrate.py"},
        "stats": stats,
        "loess": loess,
    }
    (OUT_DIR / "diversity_vs_winrate_summary.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))

    print("=== 2.2c diversity vs win rate verification report ===")
    pair = r.groupby("match_id")["win_share"].sum()
    print(f"player-matches {len(r):,}; win shares per match sum to 1: {((pair - 1).abs() < 1e-9).mean():.1%}")
    print(f"with diversity {r['diversity'].notna().sum()}; ranked with opponent rank {r['resid_div'].notna().sum()}; "
          f"within-match pairs {len(w)}")
    print(f"residual means: win {r['resid_win'].mean():.2e}, diversity {r['resid_div'].mean():.2e}")
    print(f"unranked player-matches ({len(unranked)}), first 10:\n{unranked.head(10).to_string(index=False)}")
    df = pd.DataFrame(stats)
    print(df.loc[df["surface"] == "all", ["view", "gender", "n", "r", "r_ci_low", "r_ci_high", "rho"]].to_string(index=False))
    print(f"masked: {int(df['masked'].sum())} of {len(df)}")
    wm_all = df.loc[(df["view"] == "within_match") & (df["surface"] == "all")]
    print("concordance (bootstrap vs Wilson):")
    print(wm_all[["gender", "n", "more_diverse_won_more_points", "concordance_ci_low", "concordance_ci_high",
                  "concordance_ci_low_wilson", "concordance_ci_high_wilson"]].to_string(index=False))
    print(f"within-match points for (b): {len(w)} = matches with both players' diversity "
          f"{int(r.dropna(subset=['diversity']).groupby('match_id').size().eq(2).sum())}")
    for lr in loess:
        if lr["surface"] == "all" and not lr["masked"]:
            print(f"  loess {lr['view']:15s} {lr['gender']:3s} n={lr['n']:4d} y[0]={lr['y'][0]:+.4f} y[-1]={lr['y'][-1]:+.4f} "
                  f"band inside: {all(a <= v <= b for a, v, b in zip(lr['ci_low'], lr['y'], lr['ci_high']))}")
    print("summary:", summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
