"""2.1d extras: calibration, effect size and shrinkage added to the minimax files, WITHOUT re-running the tests.

The p values, KS and Fisher results written by src/ch2_serve_minimax.py are left untouched; this script only
rebuilds the serve table with the same loaders, checks it matches the existing units and sequences one to one,
and adds new fields next to the old ones:
  runs   (2) calibration of the runs test: each sequence's directions shuffled R times (seed 42); the expected
             shares of z <= -1.96 and z >= 1.96 under independence (not 2.5% each: z is discrete for short
             sequences); observed vs expected by a permutation p (R replicate shares) and a binomial test.
  units  (3) effect size: |T win - Wide win| per unit; group mean and median, and the same with the win flags
             shuffled within each unit R times (the size of gap that chance alone produces).
         (4) empirical Bayes win rates: prior mean = the server's overall win rate on that serve number; prior
             strength kappa by beta-binomial method of moments over all unit x direction cells (per serve number);
             win_eb = (won + kappa m) / (n + kappa).

Run: python src/ch2_minimax_extras.py   (after src/ch2_serve_minimax.py)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch2_serve_minimax import DIRS, MIN_RUN, OUT, he_serves, mcp_serves, rnd  # noqa: E402

R, SEED, Z = 1000, 42, 1.96
KAPPA_MAX = 1000.0


# ---------- pure helpers (tested) ----------

def shuffled_runs_z(seq: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """R runs-test z values for random orders of the same T/Wide counts (seq = 0/1 array)."""
    n1 = seq.sum()
    n = len(seq)
    n2 = n - n1
    mu = 1 + 2 * n1 * n2 / n
    var = 2 * n1 * n2 * (2 * n1 * n2 - n) / (n ** 2 * (n - 1))
    perm = rng.permuted(np.tile(seq, (R, 1)), axis=1)
    switches = (perm[:, 1:] != perm[:, :-1]).sum(axis=1)
    return (switches + 1 - mu) / np.sqrt(var)


def eb_kappa(k: np.ndarray, n: np.ndarray, m: np.ndarray) -> float:
    """Beta-binomial prior strength by method of moments: excess spread of k/n around m beyond binomial noise."""
    obs = np.mean((k / n - m) ** 2)
    noise = np.mean(m * (1 - m) / n)
    tau2 = obs - noise
    mbar = m.mean()
    if tau2 <= 0:
        return KAPPA_MAX
    return float(np.clip(mbar * (1 - mbar) / tau2 - 1, 1.0, KAPPA_MAX))


def shrink(k: int, n: int, m: float, kappa: float) -> float:
    return (k + kappa * m) / (n + kappa)


def null_gaps(d: np.ndarray, w: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """R values of |T win - Wide win| with the win flags shuffled within the unit (d: 0 = T, 2 = Wide)."""
    perm = rng.permuted(np.tile(w, (R, 1)), axis=1)
    t, wd = d == 0, d == 2
    return np.abs(perm[:, t].mean(axis=1) - perm[:, wd].mean(axis=1))


# ---------- per source ----------

def unit_rows(sv: pd.DataFrame, u: dict) -> pd.DataFrame:
    base = sv if u["subset"] == "all" else sv.loc[sv["break_point"]]
    g = base.loc[(base["serve_no"] == u["serve_no"]) & (base["server"] == u["server"])]
    return g if u["side"] == "both" else g.loc[g["side"] == u["side"]]


def extend_units(doc: dict, sv: pd.DataFrame, rng) -> dict:
    units = doc["units"]
    # (4) prior: the server's overall win rate on that serve number, all points.
    prior = sv.groupby(["serve_no", "server"])["won"].mean()
    kappas = {}
    for s in (1, 2):
        cells = [(u["dirs"][x]["won"], u["dirs"][x]["n"], prior[(s, u["server"])])
                 for u in units if u["serve_no"] == s and u["subset"] == "all" for x in DIRS if u["dirs"][x]["n"] > 0]
        k, n, m = (np.array(v, dtype=float) for v in zip(*cells))
        kappas[s] = eb_kappa(k, n, m)

    nulls, mismatches = [], 0
    for u in units:
        g = unit_rows(sv, u)
        if len(g) != u["n"] or any(int((g["direction"] == x).sum()) != u["dirs"][x]["n"] for x in DIRS):
            mismatches += 1
        m = float(prior[(u["serve_no"], u["server"])])
        for x in DIRS:
            c = u["dirs"][x]
            c["win_eb"] = shrink(c["won"], c["n"], m, kappas[u["serve_no"]]) if c["n"] else None
        u["prior_win"] = m
        u["gap"] = abs(u["dirs"]["T"]["win"] - u["dirs"]["Wide"]["win"])
        d = g["direction"].map({"T": 0, "Body": 1, "Wide": 2}).to_numpy()
        nulls.append(null_gaps(d, g["won"].to_numpy(float), rng))
    if mismatches:
        raise SystemExit(f"{mismatches} units do not match the rebuilt serve table: re-run src/ch2_serve_minimax.py first")

    null = np.array(nulls)                      # units x R
    for grp in doc["groups"]:
        idx = [i for i, u in enumerate(units) if u["subset"] == grp["subset"] and u["serve_no"] == grp["serve_no"]
               and (grp["gender"] == "all" or u["gender"] == grp["gender"])]
        if not idx:
            continue
        gaps = np.array([units[i]["gap"] for i in idx])
        grp.update(gap_mean=float(gaps.mean()), gap_median=float(np.median(gaps)),
                   gap_mean_null=float(null[idx].mean(axis=0).mean()), gap_median_null=float(np.median(null[idx], axis=0).mean()))
    doc["meta"]["eb"] = {"prior": "the server's overall win rate on that serve number (all points)",
                         "kappa": {str(k): v for k, v in kappas.items()},
                         "method": "beta-binomial method of moments over unit × direction cells (subset all); win_eb = (won + κ·m)/(n + κ)"}
    doc["meta"]["gap"] = f"|T win − Wide win| per unit; null = win flags shuffled within each unit ({R} times, seed {SEED})"
    return doc


def extend_runs(doc: dict, sv: pd.DataFrame, rng) -> dict:
    g = sv.loc[(sv["serve_no"] == 1) & sv["direction"].isin(["T", "Wide"])].sort_values(["match_id", "order"])
    seqs = {k: (x["direction"] == "T").to_numpy(int) for k, x in g.groupby(["match_id", "server", "side"], sort=False) if len(x) >= MIN_RUN}
    few, many, mismatches = [], [], 0
    for s in doc["sequences"]:
        arr = seqs.get((s["match_id"], s["server"], s["side"]))
        if arr is None or len(arr) != s["n"]:
            mismatches += 1
            continue
        z = shuffled_runs_z(arr, rng)
        few.append(z <= -Z)
        many.append(z >= Z)
        s["p_few_null"], s["p_many_null"] = float(few[-1].mean()), float(many[-1].mean())
    if mismatches:
        raise SystemExit(f"{mismatches} sequences do not match: re-run src/ch2_serve_minimax.py first")
    few, many = np.array(few), np.array(many)  # sequences x R
    for grp in doc["groups"]:
        idx = [i for i, s in enumerate(doc["sequences"]) if grp["gender"] == "all" or s["gender"] == grp["gender"]]
        if not idx:
            continue
        zs = np.array([doc["sequences"][i]["z"] for i in idx])
        for name, obs_mask, rep in (("too_few", zs <= -Z, few[idx]), ("too_many", zs >= Z, many[idx])):
            obs, reps = obs_mask.mean(), rep.mean(axis=0)
            exp = reps.mean()
            p_perm = (1 + (np.abs(reps - exp) >= abs(obs - exp) - 1e-12).sum()) / (1 + R)
            grp[f"cal_expected_{name}"] = float(exp)
            grp[f"cal_p_{name}"] = float(p_perm)
            grp[f"cal_binom_p_{name}"] = float(stats.binomtest(int(obs_mask.sum()), len(idx), exp).pvalue)
    doc["meta"]["runs_calibration"] = (f"directions shuffled within each sequence ({R} times, seed {SEED}); expected share = mean of "
                                      "each sequence's shuffle probability; p: permutation over replicate shares (two-sided) and binomial")
    return doc


def summary_text(key: str, units: dict, runs: dict) -> str:
    g = next(x for x in units["groups"] if x["subset"] == "all" and x["serve_no"] == 1 and x["gender"] == "all")
    r = next(x for x in runs["groups"] if x["gender"] == "all")
    rel = lambda a: "about" if abs(a - 0.05) <= 0.01 else "more than" if a > 0.05 else "fewer than"  # noqa: E731
    pv = lambda p: f"= {p:.2g}" if p >= 0.001 else "< 0.001"  # noqa: E731
    return (f"In {'Hawk-Eye' if key == 'he' else 'charted'} matches, {g['share_p05']:.1%} of {g['units']} server × court units "
            f"rejected equal first-serve win rates at p < 0.05 ({rel(g['share_p05'])} the 5% expected; Fisher p {pv(g['fisher_p'])}); "
            f"the mean gap between T and Wide win rates was {g['gap_mean'] * 100:.1f} pp against {g['gap_mean_null'] * 100:.1f} pp with "
            f"shuffled payoffs. In {r['sequences']} first-serve sequences, {r['share_too_many_switches']:.1%} switched direction too often "
            f"(expected {r['cal_expected_too_many']:.1%}, permutation p {pv(r['cal_p_too_many'])}) and {r['share_too_few_switches']:.1%} "
            f"too rarely (expected {r['cal_expected_too_few']:.1%}, p {pv(r['cal_p_too_few'])}).")


MD_UNITS = """
## Added by `src/ch2_minimax_extras.py` (the tests above are not re-run)
- `units[].gap` = |T win − Wide win| (raw). `units[].prior_win` = the server's overall win rate on that serve number.
- `units[].dirs.*.win_eb` = empirical-Bayes win rate (won + κ·m)/(n + κ); κ per serve number in `meta.eb.kappa`
  (beta-binomial method of moments over unit × direction cells; capped at 1,000 when there is no spread beyond binomial noise).
- `groups[]`: gap_mean, gap_median, and gap_mean_null / gap_median_null with the win flags shuffled within each unit
  (1,000 times, seed 42): how large a gap chance alone produces.
"""
MD_RUNS = """
## Added by `src/ch2_minimax_extras.py` (the tests above are not re-run)
- Calibration: the directions of each sequence shuffled 1,000 times (seed 42). `sequences[].p_few_null` / `p_many_null` =
  that sequence's chance of z ≤ −1.96 / z ≥ 1.96 under independence (z is discrete, so this is not 2.5%).
- `groups[]`: cal_expected_too_few / cal_expected_too_many = mean of those chances; cal_p_* = two-sided permutation p of the
  observed share against the 1,000 replicate shares; cal_binom_p_* = binomial test against the expected share (approximate:
  the per-sequence chances differ).
"""
MARK = "## Added by `src/ch2_minimax_extras.py`"


def append_md(path: Path, text: str) -> None:
    md = path.with_suffix(".md")
    body = md.read_text()
    if MARK in body:
        body = body[:body.index(MARK)].rstrip() + "\n"
    md.write_text(body + text)


def main() -> int:
    for key, loader in (("he", he_serves), ("mcp", mcp_serves)):
        rng = np.random.default_rng(SEED)
        sv, _ = loader(0)
        up, rp = OUT / f"{key}_minimax_units.json", OUT / f"{key}_minimax_runs.json"
        units, runs = extend_units(json.loads(up.read_text()), sv, rng), extend_runs(json.loads(rp.read_text()), sv, rng)
        text = summary_text(key, units, runs)
        units["summary"] = runs["summary"] = text
        up.write_text(json.dumps(rnd(units), ensure_ascii=False, separators=(",", ":")))
        rp.write_text(json.dumps(rnd(runs), ensure_ascii=False, separators=(",", ":")))
        append_md(up, MD_UNITS)
        append_md(rp, MD_RUNS)
        print(f"\n=== 2.1d extras: {key.upper()} ===")
        print(f"units {len(units['units'])} (unchanged), sequences {len(runs['sequences'])} (unchanged); EB kappa {units['meta']['eb']['kappa']}")
        for grp in units["groups"]:
            if grp["gender"] == "all" and "gap_mean" in grp:
                print(f"  [{grp['subset']:11s} serve {grp['serve_no']}] gap mean {grp['gap_mean'] * 100:.1f} pp (null {grp['gap_mean_null'] * 100:.1f}), "
                      f"median {grp['gap_median'] * 100:.1f} pp (null {grp['gap_median_null'] * 100:.1f})")
        for grp in runs["groups"]:
            print(f"  runs [{grp['gender']}] too many {grp['share_too_many_switches']:.3f} vs expected {grp['cal_expected_too_many']:.3f} "
                  f"(perm p {grp['cal_p_too_many']:.3g}, binom p {grp['cal_binom_p_too_many']:.3g}); too few {grp['share_too_few_switches']:.3f} "
                  f"vs {grp['cal_expected_too_few']:.3f} (perm p {grp['cal_p_too_few']:.3g}, binom p {grp['cal_binom_p_too_few']:.3g})")
        print("summary:", text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
