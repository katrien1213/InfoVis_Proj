"""2.1a data: rally-length distribution for Chap2.1a.

Sample M from the S2 parse (Data/interim/points_parsed.parquet), Hawk-Eye cross-check
from the play_by_play files (sample H), cases from case_matches.csv (sample C).

Rally length (both sources): shots including the serve, excluding the error shot; a
double fault is 0. MCP's Rally table counts double faults in its 1-3 bin; we do the same,
so bin "1–3" means "the point ended within three shots".
CIs: bootstrap 95%, resampling matches (B = 1000, seed 42).

Output: Data/processed/ch2/rally_hist.json (+ .md)
Run:    python src/ch2_rally_hist.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
RAW_HE = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
OUT = ROOT / "Data" / "processed" / "ch2" / "rally_hist.json"

BINS = ["1–3", "4–6", "7–9", "10+"]
EDGES = [-1, 3, 6, 9, np.inf]          # -1 so that double faults (0) fall in 1–3
B, SEED, MASK_N = 1000, 42, 30
RALLY_DEF = ("MCP's convention: shots including the serve, excluding the error shot; "
             "double faults fall in 1–3, as in MCP's Rally table")


def bin_counts(df: pd.DataFrame, col: str) -> pd.DataFrame:
    """Per-match counts in each bin (matches × 4)."""
    b = pd.cut(df[col], EDGES, labels=BINS)
    return pd.crosstab(df["match_id"], b).reindex(columns=BINS, fill_value=0)


def slice_rows(counts: pd.DataFrame, gender: str, surface: str, rng: np.random.Generator) -> list[dict]:
    mat = counts.to_numpy()
    total = mat.sum(axis=0)
    n_points = int(total.sum())
    share = total / n_points
    # Match-level bootstrap: points within a match are not independent.
    idx = rng.integers(0, len(mat), size=(B, len(mat)))
    boot = mat[idx].sum(axis=1)
    boot_share = boot / boot.sum(axis=1, keepdims=True)
    lo, hi = np.percentile(boot_share, [2.5, 97.5], axis=0)
    return [{"gender": gender, "surface": surface, "bin": b, "count": int(total[i]), "share": round(float(share[i]), 4),
             "ci_low": round(float(lo[i]), 4), "ci_high": round(float(hi[i]), 4), "n_points": n_points,
             "n_matches": int(len(mat)), "masked": n_points < MASK_N} for i, b in enumerate(BINS)]


def all_slices(counts: pd.DataFrame, facets: pd.DataFrame, surfaces: list[str], rng, with_all_surface=True) -> list[dict]:
    rows = []
    for g in ("all", "M", "W"):
        for s in (["all"] if with_all_surface else []) + surfaces:
            keep = facets.index[((facets["gender"] == g) | (g == "all")) & ((facets["surface"] == s) | (s == "all"))]
            sub = counts.loc[counts.index.intersection(keep)]
            if len(sub):
                rows += slice_rows(sub, g, s, rng)
    return rows


def hawkeye_points() -> tuple[pd.DataFrame, dict]:
    """Final serve row of every point, from each H match's pbp file."""
    he = pd.read_csv(SHARED / "matches_he.csv", usecols=["match_id", "gender", "tournament"])
    frames = []
    for mid in he["match_id"]:
        p = pd.read_csv(RAW_HE / f"{mid}_pbp.csv", usecols=lambda c: c in {"point_ID", "serve_num", "rally_length",
                                                                           "is_doublefault", "is_ace"},
                        dtype={"point_ID": str})
        p["match_id"] = mid
        frames.append(p)
    p = pd.concat(frames, ignore_index=True)
    p["point_key"] = p["point_ID"].str.rsplit("_", n=1).str[0]
    last = p.sort_values("serve_num").groupby(["match_id", "point_key"]).tail(1)
    rl = pd.to_numeric(last["rally_length"], errors="coerce")
    valid = rl >= 0
    checks = {"points": int(len(last)), "invalid": int((~valid).sum()),
              "invalid_values": {str(k): int(v) for k, v in rl[~valid].value_counts(dropna=False).items()},
              "double_faults_with_rally_0": f"{(rl[last['is_doublefault'] == 1] == 0).mean():.1%}",
              "aces_with_rally_1": f"{(rl[last['is_ace'] == 1] == 1).mean():.1%}"}
    last = last.loc[valid].assign(rally_length=rl[valid])
    facets = he.assign(surface=he["tournament"].map({"australian_open": "Hard", "roland_garros": "Clay"})).set_index("match_id")
    return last, facets[["gender", "surface"]], checks


def main() -> int:
    rng = np.random.default_rng(SEED)
    pts = pd.read_parquet(INTERIM / "points_parsed.parquet")
    matches = pd.read_csv(SHARED / "matches_mcp.csv").set_index("match_id")
    cases = pd.read_csv(SHARED / "case_matches.csv")

    usable = pts.dropna(subset=["rally_count"])
    dropped = len(pts) - len(usable)
    counts = bin_counts(usable, "rally_count")
    share = all_slices(counts, matches[["gender", "surface"]], ["Hard", "Clay", "Grass"], rng)

    case_rows = []
    for c in cases.itertuples():
        row = counts.loc[c.match_id]
        n = int(row.sum())
        case_rows.append({"match_id": c.match_id, "label": c.label, "role": c.role, "gender": c.gender,
                          "surface": c.surface, "n_points": n,
                          "bins": [{"bin": b, "count": int(row[b]), "share": round(row[b] / n, 4)} for b in BINS]})

    he_pts, he_facets, he_checks = hawkeye_points()
    he_counts = bin_counts(he_pts, "rally_length")
    # Pooled AO+RG is not comparable with M's all-surface slice (which includes grass): no "all" surface for H.
    he_share = all_slices(he_counts, he_facets, ["Hard", "Clay"], rng, with_all_surface=False)

    top = {r["bin"]: r for r in share if r["gender"] == "all" and r["surface"] == "all"}
    summary = (f"In charted Grand Slam and Tour Finals matches, {top['1–3']['share']:.0%} of points end within three "
               f"shots and {top['10+']['share']:.0%} last ten shots or more.")
    data = {
        "is_mock": False,
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(len(counts)), "points": int(counts.to_numpy().sum()), "rally_definition": RALLY_DEF,
                 "ci_method": f"bootstrap 95%, resampling matches (B = {B}, seed {SEED})",
                 "excluded_points": int(dropped), "generated_by": "src/ch2_rally_hist.py"},
        "bins": BINS,
        "share": share,
        "cases": case_rows,
        "crosscheck_he": {
            "meta": {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros", "period": "2019–2021",
                     "matches": int(len(he_counts)), "points": int(he_counts.to_numpy().sum()),
                     "excluded_points": he_checks["invalid"],
                     "rally_definition": "Hawk-Eye rally_length (incl. serve; double fault = 0, ace = 1)"},
            "share": he_share,
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))

    # Validation report
    rally = pd.concat([pd.read_csv(ROOT / "Data" / "raw" / "mcp" / f"charting-{g}-stats-Rally.csv") for g in "mw"])
    rally = rally.loc[rally["match_id"].isin(matches.index) & rally["row"].isin(["1-3", "4-6", "7-9", "10"])]
    ref = rally.groupby("row")["pts"].sum().reindex(["1-3", "4-6", "7-9", "10"]).to_numpy()
    ours = counts.to_numpy().sum(axis=0)
    print("=== 2.1a rally_hist verification report ===")
    print(f"M: {len(counts)} matches, {ours.sum():,} points; excluded {dropped} (unparsed, awarded, penalty, challenge stop)")
    for b, r, o in zip(BINS, ref, ours):
        print(f"  {b:>4}: stats-Rally {r:>7,} vs ours {o:>7,}  diff {(o - r) / r:+.2%}")
    df = pd.DataFrame(share)
    g = df.groupby(["gender", "surface"])
    print(f"slices {g.ngroups}; shares sum to 1: {((g['share'].sum() - 1).abs() < 0.002).all()}; "
          f"CI contains share: {((df.ci_low <= df.share) & (df.share <= df.ci_high)).all()}; masked {int(df.masked.sum())}")
    print(f"H: {he_checks}")
    print(f"H used: {len(he_counts)} matches, {he_counts.to_numpy().sum():,} points")
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.1f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
