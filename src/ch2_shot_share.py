"""2.2b data: what mix of shot types do players use? (sample M; cases = sample C)

Categories: the 10 mutually exclusive ShotTypes groupings chosen in 2.2a (see ch2_diversity.py:
aggregate rows such as Fside, Gs or Net are exact sums of the single-letter rows and are not
used). Groups pool counts (Σ category shots / Σ shots) with a cluster bootstrap 95% CI that
resamples players; case-match players get Wilson 95% CIs (descriptive).

Output: Data/processed/ch2/shot_share.json (+ .md)
Run:    python src/ch2_shot_share.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_net_rate import TIERS, player_rank, tier_of  # noqa: E402
from ch1_repeat_placement import wilson  # noqa: E402
from ch2_diversity import TYPES  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch2" / "shot_share.json"
CATS = list(TYPES)
B, SEED, MASK_N = 1000, 42, 30


def type_counts(m: pd.DataFrame) -> pd.DataFrame:
    """Player-match rows with the 10 category counts, facets and rank tier."""
    t = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-ShotTypes.csv") for g in "mw"])
    t = t.loc[t["match_id"].isin(m["match_id"])].pivot_table(index=["match_id", "player"], columns="row",
                                                               values="shots", fill_value=0)
    for leaf in "".join(TYPES.values()) + "T":
        if leaf not in t:
            t[leaf] = 0
    pm = pd.DataFrame({k: t[list(v)].sum(axis=1) for k, v in TYPES.items()})
    pm["total_row"] = t["Total"]
    pm = pm.reset_index().merge(m[["match_id", "gender", "surface", "winner", "loser", "winner_rank", "loser_rank"]],
                                on="match_id")
    pm["rank"] = player_rank(pm)
    pm["tier"] = pm["rank"].map(tier_of)
    pm["shots"] = pm[CATS].sum(axis=1)
    return pm


def pooled_shares(part: pd.DataFrame, rng: np.random.Generator) -> list[dict]:
    """Pooled share per category with a cluster bootstrap CI (players resampled with all their matches)."""
    by_player = part.groupby("player")[CATS].sum()
    mat = by_player.to_numpy(dtype=float)
    totals = mat.sum(axis=1)
    share = mat.sum(axis=0) / totals.sum()
    idx = rng.integers(0, len(mat), size=(B, len(mat)))
    boot = mat[idx].sum(axis=1) / totals[idx].sum(axis=1, keepdims=True)
    lo, hi = np.percentile(boot, [2.5, 97.5], axis=0)
    return [{"cat": c, "count": int(mat[:, i].sum()), "share": round(float(share[i]), 4),
             "ci_low": round(float(lo[i]), 4), "ci_high": round(float(hi[i]), 4)} for i, c in enumerate(CATS)]


def main() -> int:
    rng = np.random.default_rng(SEED)
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    pm = type_counts(m)

    groups = []
    for g in ("all", "M", "W"):
        for s in ("all", "Hard", "Clay", "Grass"):
            f = pm.loc[((pm["gender"] == g) | (g == "all")) & ((pm["surface"] == s) | (s == "all"))]
            for block, label, part in [("overall", {"all": "All players", "M": "Men", "W": "Women"}[g], f)] + \
                    [("tier", t, f.loc[f["tier"] == t]) for t in TIERS]:
                groups.append({"block": block, "gender": g, "surface": s, "label": label,
                               "n_player_matches": int(len(part)), "n_players": int(part["player"].nunique()),
                               "n_shots": int(part["shots"].sum()), "masked": len(part) < MASK_N,
                               "shares": pooled_shares(part, rng) if len(part) else []})

    cases = []
    for c in pd.read_csv(SHARED / "case_matches.csv").itertuples():
        players = []
        for name in (c.player1, c.player2):
            row = pm.loc[(pm["match_id"] == c.match_id) & (pm["player"] == name)].iloc[0]
            n = int(row["shots"])
            shares = []
            for cat in CATS:
                lo, hi = wilson(int(row[cat]), n)
                shares.append({"cat": cat, "count": int(row[cat]), "share": round(row[cat] / n, 4),
                               "ci_low": round(lo, 4), "ci_high": round(hi, 4)})
            players.append({"player": name, "won": name == c.winner, "n_shots": n, "shares": shares})
        cases.append({"match_id": c.match_id, "label": c.label, "role": c.role, "gender": c.gender,
                      "surface": c.surface, "players": players})

    gd = {(x["block"], x["gender"], x["surface"], x["label"]): x for x in groups}
    sh = lambda key, cat: next(s["share"] for s in gd[key]["shares"] if s["cat"] == cat)
    allp = ("overall", "all", "all", "All players")
    drives = sh(allp, "FH drive") + sh(allp, "BH drive")
    summary = (f"In charted matches, forehand and backhand drives made up {drives:.0%} of all shots and slices "
               f"{sh(allp, 'FH slice') + sh(allp, 'BH slice'):.0%}; top-10 men hit {sh(('tier', 'M', 'all', 'Top 10'), 'FH drive'):.0%} "
               f"forehand drives against {sh(('tier', 'M', 'all', '>100'), 'FH drive'):.0%} for men outside the top 100.")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(pm["match_id"].nunique()), "player_matches": int(len(pm)),
                 "shots": int(pm["shots"].sum()),
                 "rows_used": {k: "+".join(v) for k, v in TYPES.items()},
                 "share_definition": "pooled: category shots / all shots in the group (players with more shots weigh more)",
                 "ci_method": f"groups: cluster bootstrap 95% resampling players (B = {B}, seed {SEED}); "
                              "case players: Wilson 95% (descriptive, shots within a match are not independent)",
                 "generated_by": "src/ch2_shot_share.py"},
        "categories": CATS, "tiers": TIERS, "groups": groups, "cases": cases,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 2.2b shot share verification report ===")
    pm_sum = pm[CATS].div(pm["shots"], axis=0).sum(axis=1)
    print(f"player-matches {len(pm):,}; per-player shares sum to 1: {((pm_sum - 1).abs() < 1e-9).all()}")
    print(f"category shots / ShotTypes Total: {pm['shots'].sum() / pm['total_row'].sum():.4%} "
          f"(trick shots and unknown codes excluded)")
    gs = [round(sum(s["share"] for s in g["shares"]), 3) for g in groups if g["shares"]]
    cs = [round(sum(s["share"] for s in p["shares"]), 3) for c in cases for p in c["players"]]
    print(f"group share sums in [{min(gs)}, {max(gs)}]; case-player share sums in [{min(cs)}, {max(cs)}] (rounding to 4 dp)")
    print(f"groups {len(groups)}, masked {sum(g['masked'] for g in groups)}; cases {len(cases)} × 2 players, "
          f"shots per case player {min(p['n_shots'] for c in cases for p in c['players'])}–"
          f"{max(p['n_shots'] for c in cases for p in c['players'])}")
    a = gd[allp]
    print("all players:", {s["cat"]: s["share"] for s in a["shares"]})
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
