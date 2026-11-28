"""4.3 panel (d): dose-response. Do returners who step back further on break points take away more free points?
(sample H, fix.md 4.3 ④)

Unit = returner × match with >= 5 break-point first serves faced: exactly the paired returner units of 4.3 (c)
(he_bp_returner.json `units`, comparison bp, perspective returner, metric contact_depth). For each unit:
  x = how much further back the returner made contact on break points (BP − other, m)
  y = change in the opponent's unreturned first serves on break points (BP − other), from the server unit of the
      same match (same serves, the returner is that server's only opponent)
  w = break-point first serves in the server unit
Weighted least squares y = a + b·x; CI of b by resampling matches (B = 1000, seed 42). Thirds of x: weighted
mean of y with the same resampling. Reads the JSON only; no Hawk-Eye re-read.

Output: Data/processed/ch4/he_bp_dose.json (+ .md)
Run:    python src/ch4_dose_response.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CH4 = ROOT / "Data" / "processed" / "ch4"
OUT = CH4 / "he_bp_dose.json"
B, SEED, GRID = 1000, 42, 25


def wls(x: np.ndarray, y: np.ndarray, w: np.ndarray) -> np.ndarray:
    """(intercept, slope) of weighted least squares."""
    X = np.column_stack([np.ones_like(x), x])
    return np.linalg.solve(X.T @ (X * w[:, None]), X.T @ (w * y))


def units(d: dict) -> pd.DataFrame:
    u = pd.DataFrame(d["units"])
    r = u.loc[(u["comparison"] == "bp") & (u["perspective"] == "returner") & (u["metric"] == "contact_depth")]
    s = u.loc[(u["comparison"] == "bp") & (u["perspective"] == "server") & (u["metric"] == "unret")]
    m = r.merge(s, on="match_id", suffixes=("_r", "_s"))
    m = m.loc[m["player_r"] != m["player_s"]]   # the server unit of the returner's opponent
    return pd.DataFrame({"match_id": m["match_id"], "returner": m["player_r"], "server": m["player_s"],
                         "gender": m["gender_r"], "x": m["diff_r"], "y": m["diff_s"],
                         "w": m["n_b_s"].astype(float), "n_bp_returns": m["n_b_r"]}).reset_index(drop=True)


def fit(f: pd.DataFrame) -> dict:
    """Slope, band and thirds for one gender facet, all CIs from one set of match resamples."""
    x, y, w = f["x"].to_numpy(), f["y"].to_numpy(), f["w"].to_numpy()
    a, b = wls(x, y, w)
    cut = np.quantile(x, [1 / 3, 2 / 3])
    third = np.digitize(x, cut)   # 0, 1, 2
    grid = np.linspace(np.percentile(x, 2.5), np.percentile(x, 97.5), GRID)
    mids = f["match_id"].to_numpy()
    uniq = np.unique(mids)
    members = {k: np.flatnonzero(mids == k) for k in uniq}
    rng = np.random.default_rng(SEED)
    slopes, bands, thirds = [], [], []
    for _ in range(B):
        idx = np.concatenate([members[k] for k in rng.choice(uniq, len(uniq))])
        ab = wls(x[idx], y[idx], w[idx])
        slopes.append(ab[1])
        bands.append(ab[0] + ab[1] * grid)
        thirds.append([np.average(y[idx][third[idx] == k], weights=w[idx][third[idx] == k]) if (third[idx] == k).any() else np.nan
                       for k in range(3)])
    slo, shi = np.percentile(slopes, [2.5, 97.5])
    blo, bhi = np.nanpercentile(np.array(bands), [2.5, 97.5], axis=0)
    tlo, thi = np.nanpercentile(np.array(thirds), [2.5, 97.5], axis=0)
    r4 = lambda v: round(float(v), 5)  # noqa: E731
    return {
        "n_units": int(len(f)), "n_matches": int(len(uniq)),
        "intercept": r4(a), "slope_per_m": r4(b), "slope_ci": [r4(slo), r4(shi)],
        "slope_per_10cm_pp": round(float(b) * 0.1 * 100, 3), "slope_per_10cm_pp_ci": [round(float(slo) * 10, 3), round(float(shi) * 10, 3)],
        "significant": bool(slo > 0 or shi < 0),
        "band": {"x": [r4(v) for v in grid], "fit": [r4(a + b * v) for v in grid], "ci_low": [r4(v) for v in blo], "ci_high": [r4(v) for v in bhi]},
        "thirds": [{"third": k, "x_low": r4(x[third == k].min()), "x_high": r4(x[third == k].max()), "x_mean": r4(np.average(x[third == k], weights=w[third == k])),
                    "n_units": int((third == k).sum()), "y_mean": r4(np.average(y[third == k], weights=w[third == k])),
                    "ci": [r4(tlo[k]), r4(thi[k])]} for k in range(3)],
    }


def main() -> int:
    d = json.loads((CH4 / "he_bp_returner.json").read_text())
    u = units(d)
    fits = {g: fit(u if g == "all" else u.loc[u["gender"] == g]) for g in ("all", "M", "W")}
    paired_n = next(r["n_units"] for r in d["results"] if r["comparison"] == "bp" and r["perspective"] == "returner"
                    and r["metric"] == "contact_depth" and r["gender"] == "all" and r["mode"] == "paired")
    fa = fits["all"]
    lo, hi = fa["slope_per_10cm_pp_ci"]
    verdict = ("is significant" if fa["significant"] else "is not significant: returners who stepped back further did not take "
               "away more unreturned serves")
    summary = (f"In Hawk-Eye matches, per 10 cm a returner stepped back on break points, the server's unreturned first serves "
               f"changed by {fa['slope_per_10cm_pp']:+.2f} pp [{lo:+.2f}, {hi:+.2f}] ({fa['n_units']} returner × match units); "
               f"the dose-response {verdict}.")
    names = d.get("names", {})
    data = {
        "summary": summary,
        "meta": {"sample": "H", "description": d["meta"]["description"], "period": d["meta"]["period"],
                 "unit": "returner × match with >= 5 break-point first serves faced (the paired returner units of 4.3 (c))",
                 "x": "return contact further behind the baseline on break points than on other first serves (m; BP − other)",
                 "y": "opponent's unreturned first serves, BP − other (share), from the server unit of the same match",
                 "weight": "break-point first serves in the server unit",
                 "model": "weighted least squares y = a + b·x", "thirds": "tertiles of x; weighted mean of y",
                 "ci_method": f"bootstrap 95% resampling matches (B = {B}, seed {SEED}); band = pointwise percentile interval",
                 "paired_units_4_3c": paired_n, "generated_by": "src/ch4_dose_response.py"},
        "fits": fits,
        "units": [{"match_id": r.match_id, "returner": names.get(r.returner, r.returner), "server": names.get(r.server, r.server),
                   "gender": r.gender, "x": round(r.x, 4), "y": round(r.y, 4), "w": int(r.w)} for r in u.itertuples()],
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 4.3 (d) dose-response verification report ===")
    print(f"units {len(u)} (paired returner units in 4.3 (c): {paired_n}; equal: {len(u) == paired_n}); matches {u['match_id'].nunique()}")
    print(f"x range [{u['x'].min():.2f}, {u['x'].max():.2f}] m; y range [{u['y'].min():.3f}, {u['y'].max():.3f}]; weights {u['w'].min():.0f}–{u['w'].max():.0f}")
    for g, f in fits.items():
        print(f"  [{g:3}] n {f['n_units']:4d}  slope {f['slope_per_10cm_pp']:+.3f} pp per 10 cm {f['slope_per_10cm_pp_ci']}  "
              f"thirds {[t['y_mean'] for t in f['thirds']]}")
    print("summary:", summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
