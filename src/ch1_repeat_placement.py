"""1.1a data: does placing the ball where you just placed it win more points? (sample H)

Pairs: the same player's consecutive shots in a point (strike k and k+2), rally shots only
(k >= 2: serves always land in the service box and would look like repeats). Both bounces
must be tracked and on the opponent half; the second may land out, so errors count.
Repeat, two definitions (both written out):
  zone     — both bounces in the same 3×3 zone (S3 grid: short/mid/deep × left/centre/right)
  distance — bounces less than r metres apart (--r, default 1.5)
Outcome: the hitter won the point. Wilson 95% CIs; pairs from one point/match are not
independent, so the intervals are optimistic (stated in the .md and the data note).

Output: Data/processed/ch1/he_repeat_placement.json (+ .md)
Run:    python src/ch1_repeat_placement.py [--r 1.5]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
RAW_HE = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
OUT = ROOT / "Data" / "processed" / "ch1" / "he_repeat_placement.json"

DEPTHS = ["deep", "mid", "short"]            # court order, baseline first (top of the chart)
LATERALS = ["left", "centre", "right"]       # hitter's view
GRID = {"rows": 60, "cols": 30, "depth_max": 13.0, "half_width": 5.5}
BANDWIDTH = 0.5
MASK_N = 30
Z = 1.959964


def wilson(wins: int, n: int) -> tuple[float, float]:
    if n == 0:
        return (np.nan, np.nan)
    p = wins / n
    d = 1 + Z**2 / n
    centre = (p + Z**2 / (2 * n)) / d
    half = Z * np.sqrt(p * (1 - p) / n + Z**2 / (4 * n**2)) / d
    return (max(0.0, centre - half), min(1.0, centre + half))


def build_pairs(s: pd.DataFrame, r: float) -> pd.DataFrame:
    """Same-hitter pairs (k, k+2) of rally shots with both bounces on the opponent half."""
    s = s.sort_values(["match_id", "point_key", "strike_index"])
    g = s.groupby(["match_id", "point_key"], sort=False)
    nxt = {c: g[c].shift(-2) for c in ["strike_index", "hitter_id", "n_bounce_x", "n_bounce_y", "depth_zone",
                                         "lateral_zone", "hitter_won_point"]}
    p = s.assign(**{f"next_{c}": v for c, v in nxt.items()})
    # shift(-2) inside a point is the same player's next shot only if strikes are consecutive
    p = p.loc[(p["strike_index"] >= 2) & (p["next_strike_index"] == p["strike_index"] + 2)
              & (p["next_hitter_id"] == p["hitter_id"])]
    p = p.loc[(p["n_bounce_x"] > 0) & (p["next_n_bounce_x"] > 0)]
    dist = np.hypot(p["n_bounce_x"] - p["next_n_bounce_x"], p["n_bounce_y"] - p["next_n_bounce_y"])
    return pd.DataFrame({
        "match_id": p["match_id"], "point_key": p["point_key"], "k": p["strike_index"],
        "x2": p["next_n_bounce_x"], "y2": p["next_n_bounce_y"],
        "zone2": p["next_depth_zone"].astype(str) + "-" + p["next_lateral_zone"].astype(str),
        "repeat_zone": (p["depth_zone"] == p["next_depth_zone"]) & (p["lateral_zone"] == p["next_lateral_zone"]),
        "repeat_distance": dist < r,
        "distance": dist,
        "won": p["next_hitter_won_point"].astype(bool),
    })


def density(x: np.ndarray, y: np.ndarray) -> list[float]:
    """Share of bounces per m², rows = depth from the net (0 → 13 m), cols = hitter's left → right."""
    rows, cols, dmax, hw = GRID["rows"], GRID["cols"], GRID["depth_max"], GRID["half_width"]
    h, _, _ = np.histogram2d(x, y, bins=[rows, cols], range=[[0, dmax], [-hw, hw]])
    h = h[:, ::-1]  # +y is the hitter's left: put it in column 0
    cell_x, cell_y = dmax / rows, 2 * hw / cols
    h = gaussian_filter(h, sigma=(BANDWIDTH / cell_x, BANDWIDTH / cell_y), mode="constant")
    h = h / (len(x) * cell_x * cell_y) if len(x) else h
    return [round(float(v), 4) for v in h.ravel()]


def facet_slices(pairs: pd.DataFrame):
    for g in ("all", "M", "W"):
        for s in ("all", "Hard", "Clay"):
            mask = ((pairs["gender"] == g) | (g == "all")) & ((pairs["surface"] == s) | (s == "all"))
            yield g, s, pairs.loc[mask]


def rate_row(base: dict, sub: pd.DataFrame) -> dict:
    n, wins = int(len(sub)), int(sub["won"].sum())
    lo, hi = wilson(wins, n)
    return base | {"n": n, "wins": wins, "rate": round(wins / n, 4) if n else None,
                   "ci_low": round(lo, 4) if n else None, "ci_high": round(hi, 4) if n else None, "masked": n < MASK_N}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--r", type=float, default=1.5, help="distance threshold (m) for the distance definition")
    args = ap.parse_args()

    cols = ["match_id", "point_key", "strike_index", "hitter_id", "hitter_won_point", "n_bounce_x", "n_bounce_y",
            "depth_zone", "lateral_zone", "is_serve"]
    s = pd.read_parquet(INTERIM / "shots_he.parquet", columns=cols)
    he = pd.read_csv(SHARED / "matches_he.csv", usecols=["match_id", "gender", "tournament"])
    he["surface"] = he["tournament"].map({"australian_open": "Hard", "roland_garros": "Clay"})

    # Candidate pairs before the bounce filter: a point with n strikes has max(0, n - 3) pairs (k >= 2, k + 2 <= n).
    n_strikes = s.groupby(["match_id", "point_key"])["strike_index"].max()
    candidates = int((n_strikes - 3).clip(lower=0).sum())
    pairs = build_pairs(s, args.r).merge(he[["match_id", "gender", "surface"]], on="match_id", how="left")

    zones, overall, dens = [], [], []
    for definition in ("zone", "distance"):
        rep = pairs[f"repeat_{definition}"]
        for g, srf, sub in facet_slices(pairs):
            r_sub = rep.loc[sub.index]
            for kind, part in (("repeat", sub.loc[r_sub]), ("other", sub.loc[~r_sub])):
                base = {"definition": definition, "gender": g, "surface": srf, "kind": kind}
                overall.append(rate_row(base, part))
                for d in DEPTHS:
                    for lat in LATERALS:
                        zones.append(rate_row(base | {"zone": f"{d}-{lat}", "depth": d, "lateral": lat},
                                              part.loc[part["zone2"] == f"{d}-{lat}"]))
                dens.append({"definition": definition, "gender": g, "surface": srf, "kind": kind,
                             "n": int(len(part)), "values": density(part["x2"].to_numpy(), part["y2"].to_numpy())})

    # Tracked vs all points (validation): S3 points against play_by_play final-serve rows.
    tracked_points = int(s.loc[s["is_serve"]].groupby(["match_id", "point_key"]).ngroups)
    pbp_points = 0
    for mid in he["match_id"]:
        p = pd.read_csv(RAW_HE / f"{mid}_pbp.csv", usecols=["point_ID"], dtype=str)
        pbp_points += p["point_ID"].str.rsplit("_", n=1).str[0].nunique()

    ov = {(o["definition"], o["gender"], o["surface"], o["kind"]): o for o in overall}
    rz, oz = ov[("zone", "all", "all", "repeat")], ov[("zone", "all", "all", "other")]
    rd, od = ov[("distance", "all", "all", "repeat")], ov[("distance", "all", "all", "other")]
    # The two definitions differ in sign, so the summary reports both rather than picking one.
    summary = (f"Repeating a placement changes little: players won {rz['rate']:.1%} of points after two shots to the "
               f"same zone (vs {oz['rate']:.1%} otherwise) and {rd['rate']:.1%} after two bounces within "
               f"{args.r:g} m (vs {od['rate']:.1%}).")
    data = {
        "summary": summary,
        "meta": {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros", "period": "2019–2021",
                 "matches": int(pairs["match_id"].nunique()), "tracked_points": tracked_points,
                 "pbp_points": pbp_points, "candidate_pairs": candidates, "pairs": int(len(pairs)), "r_m": args.r, "bandwidth_m": BANDWIDTH,
                 "ci_method": "Wilson 95% (pairs within a point are not independent; intervals are optimistic)",
                 "pair_rule": "same player's consecutive rally shots (strike k and k+2, serves excluded), both "
                              "bounces tracked on the opponent half; outcome = hitter won the point",
                 "generated_by": "src/ch1_repeat_placement.py"},
        "definitions": {"zone": "both bounces in the same of 9 zones (3 depths × 3 lateral thirds)",
                        "distance": f"bounces less than {args.r:g} m apart"},
        "depths": DEPTHS, "laterals": LATERALS,
        "zone_bounds": {"depth_m": {"short": [0, 6.40], "mid": [6.40, 9.14], "deep": [9.14, None]},
                        "lateral_m": {"left": [1.372, None], "centre": [-1.372, 1.372], "right": [None, -1.372]}},
        "grid": GRID | {"bandwidth_m": BANDWIDTH, "layout": "row-major; rows = depth 0→13 m from the net, "
                                                           "cols = hitter's left (+5.5 m) → right (−5.5 m)",
                        "units": "share of bounces per m²"},
        "overall": overall,
        "zones": zones,
        "density": dens,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 1.1a repeat placement verification report ===")
    print(f"tracked points {tracked_points:,} of {pbp_points:,} pbp points ({tracked_points / pbp_points:.1%})")
    print(f"candidate pairs {candidates:,}; usable (both bounces on opponent half) {len(pairs):,} ({len(pairs) / candidates:.1%})")
    for d in ("zone", "distance"):
        print(f"repeat share ({d}): {pairs[f'repeat_{d}'].mean():.1%}")
        for kind in ("repeat", "other"):
            o = ov[(d, "all", "all", kind)]
            print(f"   {kind:>6}: {o['rate']:.1%} [{o['ci_low']:.1%}, {o['ci_high']:.1%}] n={o['n']:,}")
    zdf = pd.DataFrame(zones)
    print(f"zone rows {len(zdf)}; masked {int(zdf['masked'].sum())}; wins<=n: {(zdf['wins'] <= zdf['n']).all()}")
    sums = zdf.groupby(["definition", "gender", "surface", "kind"])["n"].sum()
    tot = pd.DataFrame(overall).set_index(["definition", "gender", "surface", "kind"])["n"]
    print(f"zone n sums equal overall n: {(sums == tot.loc[sums.index]).all()}")
    print(f"pairs with missing facet: {int(pairs['gender'].isna().sum())}")
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
