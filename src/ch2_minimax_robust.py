"""1.1 robustness (fix.md 1.1 ②): randomised Fisher exact test per unit, then KS on the p values, men and women apart.

As in Walker & Wooders (2001) and Gauriot, Page & Wooders, each server × court × serve-number unit is tested
on the two-way choice T vs Wide (Body serves left out: the exact test needs a 2 × 2 table). Conditional on the
table's margins (serves to T, serves to Wide, points won), the number of T serves won, X, is hypergeometric.
The two-sided randomised p value orders tables by their probability f:

    p = P(f(X) < f(x)) + U · P(f(X) = f(x)),   U ~ Uniform(0, 1)

so that, under the null of equal win rates, p is exactly Uniform(0, 1) (the plain Fisher p, U = 1, is
conservative and piles up at 1 for small tables). The units' p values are then compared with Uniform(0, 1) by a
KS test, per gender. Calibration: the win flags are shuffled within each unit and p recomputed; its KS
statistic should be close to 0.

Like src/ch2_minimax_extras.py, nothing already in the files is re-computed or changed: the serve table is
rebuilt with the same loaders, each unit is matched one to one with the JSON (stops on any mismatch), and only
new fields are added (`units[].p_fisher_rand`, `groups[].robust`, `groups[].serves`, a sentence appended to
`summary`, `meta.robustness`).

Order:   src/ch2_serve_minimax.py -> src/ch2_minimax_extras.py -> this script
Run:     python src/ch2_minimax_robust.py            (both sources, writes Data/processed/ch2/{he,mcp}_minimax_*.json)
         python src/ch2_minimax_robust.py --trial    (3 Hawk-Eye matches, low thresholds, Data/interim/trial/)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch2_minimax_extras import unit_rows  # noqa: E402
from ch2_serve_minimax import DIRS, OUT, he_serves, mcp_serves, rnd  # noqa: E402

SEED, ALPHA = 42, 0.05
TRIAL = "--trial" in sys.argv
TRIAL_DIR = OUT.parents[2] / "interim" / "trial"
SENTENCE_START = " Robustness (randomised Fisher"   # marks our sentence in `summary`, so re-runs replace it


# ---------- pure helpers (tested) ----------

def fisher_rand_p(t_won: int, t_n: int, w_won: int, w_n: int, u: float) -> float:
    """Two-sided randomised Fisher exact p for a 2 x 2 table (T / Wide x won / lost), u ~ Uniform(0, 1)."""
    won, n = t_won + w_won, t_n + w_n
    if t_n == 0 or w_n == 0 or won == 0 or won == n:
        return 1.0                       # one margin is empty: the table carries no information
    dist = stats.hypergeom(n, won, t_n)  # X = T serves won, given the margins
    support = np.arange(max(0, t_n - (n - won)), min(t_n, won) + 1)
    pmf = dist.pmf(support)
    f_obs = dist.pmf(t_won)
    tol = f_obs * 1e-7                   # pmf values that are equal up to rounding count as ties
    less = pmf[pmf < f_obs - tol].sum()
    ties = pmf[np.abs(pmf - f_obs) <= tol].sum()
    return float(min(1.0, less + u * ties))


def unit_table(g: pd.DataFrame) -> tuple[int, int, int, int]:
    """(T won, T serves, Wide won, Wide serves) of one unit's serve rows."""
    t, w = g.loc[g["direction"] == "T", "won"], g.loc[g["direction"] == "Wide", "won"]
    return int(t.sum()), int(len(t)), int(w.sum()), int(len(w))


def ks_block(p: np.ndarray, p_cal: np.ndarray) -> dict:
    if len(p) == 0:
        return {"units": 0}
    ks, cks = stats.kstest(p, "uniform"), stats.kstest(p_cal, "uniform")
    return {"units": int(len(p)), "share_p05": float((p < ALPHA).mean()), "ks_stat": float(ks.statistic), "ks_p": float(ks.pvalue),
            "cal_ks_stat": float(cks.statistic), "cal_ks_p": float(cks.pvalue)}


# ---------- per source ----------

def extend(doc: dict, sv: pd.DataFrame) -> dict:
    rng, rng_cal = np.random.default_rng(SEED), np.random.default_rng(SEED + 1)
    units = doc["units"]
    p_cal, tw_serves, mismatches = [], [], 0
    for u in units:
        g = unit_rows(sv, u)
        if len(g) != u["n"] or any(int((g["direction"] == x).sum()) != u["dirs"][x]["n"] for x in DIRS):
            mismatches += 1
            continue
        tw, tn, ww, wn = unit_table(g)
        u["p_fisher_rand"] = fisher_rand_p(tw, tn, ww, wn, rng.random())
        # Calibration: shuffle the win flags of the unit's T and Wide serves, then the same test.
        sub = g.loc[g["direction"].isin(["T", "Wide"])]
        flags = rng_cal.permutation(sub["won"].to_numpy(bool))
        is_t = (sub["direction"] == "T").to_numpy()
        p_cal.append(fisher_rand_p(int(flags[is_t].sum()), int(is_t.sum()), int(flags[~is_t].sum()), int((~is_t).sum()), rng_cal.random()))
        tw_serves.append(tn + wn)
    if mismatches:
        raise SystemExit(f"{mismatches} units do not match the rebuilt serve table: re-run src/ch2_serve_minimax.py first")
    p_cal, tw_serves = np.array(p_cal), np.array(tw_serves)

    for grp in doc["groups"]:
        idx = [i for i, u in enumerate(units) if u["subset"] == grp["subset"] and u["serve_no"] == grp["serve_no"]
               and (grp["gender"] == "all" or u["gender"] == grp["gender"])]
        grp["serves"] = int(sum(units[i]["n"] for i in idx))
        grp["robust"] = {**ks_block(np.array([units[i]["p_fisher_rand"] for i in idx]), p_cal[idx]),
                         "serves_T_Wide": int(tw_serves[idx].sum())}
    doc["meta"]["robustness"] = (
        "randomised two-sided Fisher exact test per unit on T vs Wide (Body left out), p = P(f(X) < f(x)) + U·P(f(X) = f(x)) "
        f"with X hypergeometric given the margins and U ~ Uniform(0, 1) (seed {SEED}); then a KS test of the units' p values "
        "against Uniform(0, 1), per gender, as in Walker & Wooders (2001) and Gauriot, Page & Wooders. Calibration: win flags "
        f"shuffled within each unit (seed {SEED + 1}).")
    doc["meta"]["serves_definition"] = "groups[].serves = serves in the tested units (all directions, faults included)"
    return doc


def sentence(doc: dict) -> str:
    g = {x["gender"]: x for x in doc["groups"] if x["subset"] == "all" and x["serve_no"] == 1}
    pv = lambda p: f"{p:.2g}" if p >= 0.001 else "< 0.001"  # noqa: E731
    m, w = g["M"]["robust"], g["W"]["robust"]
    return (f"{SENTENCE_START} + KS, first serves): men p = {pv(m['ks_p'])} ({m['units']} units, {m['share_p05']:.1%} at p < 0.05), "
            f"women p = {pv(w['ks_p'])} ({w['units']} units, {w['share_p05']:.1%}).")


def with_sentence(summary: str, doc: dict) -> str:
    base = summary.split(SENTENCE_START)[0]
    return base + sentence(doc)


MARK = "## Added by `src/ch2_minimax_robust.py`"
MD = MARK + """ (the tests above are not re-run)
- `units[].p_fisher_rand`: randomised two-sided Fisher exact p for equal win rates with T and Wide serves (Body left out),
  conditional on the unit's margins; exactly Uniform(0, 1) under the null (the plain Fisher p is conservative).
- `groups[].robust`: units, share_p05, ks_stat / ks_p (KS of those p values against Uniform(0, 1)), cal_ks_stat / cal_ks_p
  (the same with the win flags shuffled within each unit; should be ~ uniform), serves_T_Wide.
- `groups[].serves`: serves in the tested units (all directions, faults included); used for "this figure uses N first serves".
- `summary` ends with the robustness result, men and women apart. Method: Walker & Wooders (2001); Gauriot, Page & Wooders.
"""


def append_md(path: Path) -> None:
    md = path.with_suffix(".md")
    body = md.read_text()
    if MARK in body:
        body = body[:body.index(MARK)].rstrip() + "\n"
    md.write_text(body.rstrip() + "\n\n" + MD)


def report(key: str, doc: dict) -> None:
    print(f"\n=== 1.1 robustness: {key.upper()} ===")
    for grp in doc["groups"]:
        r = grp["robust"]
        if not r.get("units"):
            continue
        print(f"  [{grp['subset']:11s} serve {grp['serve_no']} {grp['gender']:3s}] units {r['units']:4d}, serves {grp['serves']:,}; "
              f"rand-Fisher p<.05 {r['share_p05']:.1%}, KS p {r['ks_p']:.3g} (chi-square KS p {grp['ks_p']:.3g}) | "
              f"shuffled: KS stat {r['cal_ks_stat']:.3f} (p {r['cal_ks_p']:.3g})")
    g1 = {x["gender"]: x for x in doc["groups"] if x["subset"] == "all" and x["serve_no"] == 1}
    print(f"  check: men {g1['M']['units']} + women {g1['W']['units']} = {g1['M']['units'] + g1['W']['units']} "
          f"(all {g1['all']['units']}): {g1['M']['units'] + g1['W']['units'] == g1['all']['units']}")
    print("  summary:", doc["summary"])


def trial() -> int:
    """3 Hawk-Eye matches, units rebuilt here with low thresholds: exercises the test and the report only."""
    sv, _ = he_serves(3)
    rng, rng_cal = np.random.default_rng(SEED), np.random.default_rng(SEED + 1)
    rows = []
    for (server, side, serve_no), g in sv.groupby(["server", "side", "serve_no"]):
        tw, tn, ww, wn = unit_table(g)
        if tn < 3 or wn < 3:
            continue
        sub = g.loc[g["direction"].isin(["T", "Wide"])]
        flags = rng_cal.permutation(sub["won"].to_numpy(bool))
        is_t = (sub["direction"] == "T").to_numpy()
        rows.append({"server": server, "side": side, "serve_no": int(serve_no), "gender": g["gender"].iat[0],
                     "p": fisher_rand_p(tw, tn, ww, wn, rng.random()),
                     "p_cal": fisher_rand_p(int(flags[is_t].sum()), int(is_t.sum()), int(flags[~is_t].sum()), int((~is_t).sum()), rng_cal.random())})
    df = pd.DataFrame(rows)
    TRIAL_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(TRIAL_DIR / "minimax_robust_trial.csv", index=False)
    print(f"=== 1.1 robustness: trial on 3 matches ===\nunits {len(df)} ({df['gender'].value_counts().to_dict()})")
    print(df.to_string(index=False))
    print(ks_block(df["p"].to_numpy(), df["p_cal"].to_numpy()))
    return 0


def main() -> int:
    if TRIAL:
        return trial()
    for key, loader in (("he", he_serves), ("mcp", mcp_serves)):
        sv, _ = loader(0)
        up, rp = OUT / f"{key}_minimax_units.json", OUT / f"{key}_minimax_runs.json"
        units, runs = extend(json.loads(up.read_text()), sv), json.loads(rp.read_text())
        units["summary"] = runs["summary"] = with_sentence(units["summary"], units)
        up.write_text(json.dumps(rnd(units), ensure_ascii=False, separators=(",", ":")))
        rp.write_text(json.dumps(rnd(runs), ensure_ascii=False, separators=(",", ":")))
        append_md(up)
        report(key, units)
    return 0


if __name__ == "__main__":
    sys.exit(main())
