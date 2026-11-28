"""3.3 panel (c): does rank track skill, tactics, both? (sample M, fix.md 3.3 ②)

For each metric, Spearman ρ between the player-match value and ln(rank at the event), by gender, with a
95% CI from resampling matches (both players of a match move together; B = 1000, seed 42, a fresh
generator per row so adding a row never shifts another's interval). Same definition as 3.3 (b).

  skill    the six indicators of 3.3 (rank_vs_index.csv, rate_*) and the composite index. The composite row
           is copied from radar.json `rank_index_correlation`, so (b) and (c) show the same interval; the
           script recomputes its point estimate as a check.
  tactics  net rate (Figure 2.2: net points / points played, ch1_net_rate.load_player_matches),
           diversity (Figure 2.3: diversity_player_match.csv),
           forehand-drive share and slice share (FH + BH slice) of all shots (Figure A4: ch2_shot_share.type_counts).

Output: Data/processed/ch3/skill_vs_rank.json (+ .md)
Run:    python src/ch3_skill_tactics.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_net_rate import load_player_matches  # noqa: E402
from ch2_diversity_winrate import corr, match_bootstrap  # noqa: E402
from ch2_shot_share import type_counts  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SHARED = ROOT / "Data" / "processed" / "shared"
CH2, CH3 = ROOT / "Data" / "processed" / "ch2", ROOT / "Data" / "processed" / "ch3"
OUT = CH3 / "skill_vs_rank.json"
SEED, B = 42, 1000

SKILL = [("first_in", "1st serves in"), ("first_won", "1st-serve points won"), ("second_won", "2nd-serve points won"),
         ("return_won", "Return points won"), ("winners", "Winners per point played"),
         ("unforced", "Unforced errors per point played")]


def metric_tables() -> list[tuple[str, str, str, str, pd.DataFrame]]:
    """(group, key, label, source figure, frame with match_id, gender, rank, value) for every metric."""
    rvi = pd.read_csv(CH3 / "rank_vs_index.csv")
    out = [("skill", k, lab, "3.3", rvi.rename(columns={f"rate_{k}": "value"})) for k, lab in SKILL]
    net, _ = load_player_matches()
    out.append(("tactics", "net_rate", "Net points per point played", "2.2", net.rename(columns={"rate": "value"})))
    div = pd.read_csv(CH2 / "diversity_player_match.csv")
    out.append(("tactics", "diversity", "Diversity index", "2.3", div.rename(columns={"diversity": "value"})))
    tc = type_counts(pd.read_csv(SHARED / "matches_mcp.csv"))
    tc = tc.loc[tc["shots"] > 0]
    out.append(("tactics", "fh_drive_share", "Forehand drives, share of shots", "A4", tc.assign(value=tc["FH drive"] / tc["shots"])))
    out.append(("tactics", "slice_share", "Slices, share of shots", "A4",
                tc.assign(value=(tc["FH slice"] + tc["BH slice"]) / tc["shots"])))
    return out


def main() -> int:
    radar = json.loads((CH3 / "radar.json").read_text())
    composite = {c["gender"]: c for c in radar["rank_index_correlation"]}
    rvi = pd.read_csv(CH3 / "rank_vs_index.csv")
    rows, checks = [], []
    for g in ("M", "W"):
        # Composite: copied, with the point estimate recomputed from the same rows as a check.
        part = rvi.loc[(rvi["gender"] == g) & rvi["rank"].notna() & rvi["index"].notna()]
        _, rho_check = corr(np.log(part["rank"].to_numpy()), part["index"].to_numpy())
        c = composite[g]
        checks.append((g, c["rho"], round(rho_check, 3)))
        rows.append({"group": "skill", "key": "composite", "label": "Composite index (mean of the six percentiles)",
                     "source": "3.3", "gender": g, "n": c["n"], "n_matches": int(part["match_id"].nunique()),
                     "rho": c["rho"], "rho_ci_low": c["rho_ci_low"], "rho_ci_high": c["rho_ci_high"],
                     "from": "radar.json rank_index_correlation"})
    for group, key, label, src, df in metric_tables():
        for g in ("M", "W"):
            part = df.loc[(df["gender"] == g) & df["rank"].notna() & df["value"].notna()]
            x, y = np.log(part["rank"].to_numpy(float)), part["value"].to_numpy(float)
            _, rho = corr(x, y)
            _, (lo, hi) = match_bootstrap(x, y, part["match_id"].to_numpy(), np.random.default_rng(SEED))
            rows.append({"group": group, "key": key, "label": label, "source": src, "gender": g, "n": int(len(part)),
                         "n_matches": int(part["match_id"].nunique()), "rho": round(rho, 3),
                         "rho_ci_low": round(float(lo), 3), "rho_ci_high": round(float(hi), 3), "from": "recomputed"})

    order = ["composite"] + [k for k, _ in SKILL] + ["net_rate", "diversity", "fh_drive_share", "slice_share"]
    rows.sort(key=lambda r: (order.index(r["key"]), r["gender"]))
    get = {(r["key"], r["gender"]): r for r in rows}
    excl = lambda grp: [r for r in rows if r["group"] == grp and (r["rho_ci_low"] > 0 or r["rho_ci_high"] < 0)]  # noqa: E731
    skill_n = sum(1 for r in rows if r["group"] == "skill")
    med = lambda grp: float(np.median([abs(r["rho"]) for r in rows if r["group"] == grp]))  # noqa: E731
    f = lambda k: f"{get[(k, 'M')]['rho']:+.2f} men, {get[(k, 'W')]['rho']:+.2f} women"  # noqa: E731
    # Wording agreed with the authors: tactical *choices* (net, forehand share) sit at 0; slice share and diversity
    # rise among lower-ranked players, which reads as defending (Figure 2.3), not as a choice that wins.
    summary = (f"In charted matches, skill tracks rank and tactical choices mostly do not: the skill measures had a median "
               f"|ρ| of {med('skill'):.2f} ({len(excl('skill'))} of {skill_n} intervals exclude 0); net play ({f('net_rate')}) "
               f"and forehand-drive share ({f('fh_drive_share')}) sit near 0, while lower-ranked players slice more "
               f"({f('slice_share')}) and vary more ({f('diversity')}), which looks like defending (2.3), not a choice that wins.")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "rho": "Spearman ρ between the player-match value and ln(player's rank at the event), within gender; "
                        "negative = higher among better-ranked players",
                 "ci_method": f"bootstrap 95% resampling matches (B = {B}, seed {SEED}; a fresh generator per row)",
                 "composite": "copied from radar.json rank_index_correlation (same definition), point estimate re-checked",
                 "sources": {"3.3": "rank_vs_index.csv rate_* (MCP Overview)",
                             "2.2": "net points / (serve + return points), MCP NetPoints + Overview (as net_rate_by_tier.json)",
                             "2.3": "diversity_player_match.csv",
                             "A4": "MCP ShotTypes counts, the 10 categories of shot_share.json; slice = FH slice + BH slice"},
                 "generated_by": "src/ch3_skill_tactics.py"},
        "rows": rows,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))

    print("=== 3.3 (c) skill vs tactics verification report ===")
    for g, a, b in checks:
        print(f"composite ρ [{g}]: radar.json {a:+.3f}, recomputed {b:+.3f}, equal: {abs(a - b) < 0.0015}")
    for r in rows:
        print(f"  {r['group']:<7} {r['key']:<15} {r['gender']}  n {r['n']:5d}  ρ {r['rho']:+.3f} [{r['rho_ci_low']:+.3f}, {r['rho_ci_high']:+.3f}]")
    print("summary:", summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
