"""3.2b data: did the underdogs change the tempo? (sample C against baselines from M)

For each case match with role "underdog" (case_matches.csv): the match's mean rally length and the share
of points over within 3 shots, for all points and split by who served. Compared with baselines built from
other M matches (the case match always excluded):
  favourite_all      the higher-ranked player's other matches (as specified)
  favourite_surface  the same, on the case match's surface only
  underdog_all       the underdog's own other matches
z = (case value - baseline mean) / baseline sd over matches; null when the baseline has < MIN_BASE matches.

Rally length = points_parsed.rally_count (MCP convention: shots incl. the serve, excl. the error shot;
double fault = 0), as in 2.1a. Within 3 shots = rally_count <= 3.
Underdog = the player with the higher rank number (from winner/loser ranks, matched by name), never
player order.

Output: Data/processed/ch3/upset_deviation_<match_id>.json (+ .md) for each case match
Run:    python src/ch3_upset_tempo.py          (all case matches)
        python src/ch3_upset_tempo.py --dry    (first case match, report only, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch3"

MIN_BASE, B, SEED, SHORT = 3, 1000, 42, 3
UPSET_GAP = 30  # same threshold as matches_mcp.is_upset
METRICS = ["mean_rally", "within3"]
SPLITS = ["all", "underdog_serving", "favourite_serving"]
BASELINES = ["favourite_all", "favourite_surface", "underdog_all"]


# ---------- pure helpers (tested) ----------

def rally_metrics(rallies) -> dict:
    r = np.asarray(rallies, dtype=float)
    r = r[~np.isnan(r)]
    if len(r) == 0:
        return {"n_points": 0, "mean_rally": None, "within3": None}
    return {"n_points": int(len(r)), "mean_rally": float(r.mean()), "within3": float((r <= SHORT).mean())}


def underdog_favourite(row) -> tuple[str, str]:
    """(underdog, favourite) by rank number: the larger number is the underdog."""
    if row["winner_rank"] > row["loser_rank"]:
        return row["winner"], row["loser"]
    return row["loser"], row["winner"]


def z_score(value: float | None, base: list[float]) -> float | None:
    if value is None or len(base) < MIN_BASE:
        return None
    sd = float(np.std(base, ddof=1))
    return None if sd == 0 else (value - float(np.mean(base))) / sd


def boot_mean_ci(values: np.ndarray, rng: np.random.Generator) -> tuple[float | None, float | None]:
    if len(values) < 2:
        return None, None
    idx = rng.integers(0, len(values), size=(B, len(values)))
    lo, hi = np.percentile(values[idx].mean(axis=1), [2.5, 97.5])
    return float(lo), float(hi)


# ---------- per-match metrics ----------

def load_points() -> pd.DataFrame:
    pp = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "Svr", "parse_ok", "rally_count"])
    return pp.loc[pp["parse_ok"].fillna(False).astype(bool) & pp["rally_count"].notna()]


def player_match_metrics(pp: pd.DataFrame, m: pd.DataFrame) -> pd.DataFrame:
    """One row per (match, player): metrics on all points, the player's service points, the opponent's."""
    d = pp.merge(m[["match_id", "player1", "player2"]], on="match_id")
    d["server"] = np.where(d["Svr"] == 1, d["player1"], d["player2"])
    rows = []
    for mid, x in d.groupby("match_id", sort=False):
        allm = rally_metrics(x["rally_count"])
        for p in (x["player1"].iat[0], x["player2"].iat[0]):
            own = rally_metrics(x.loc[x["server"] == p, "rally_count"])
            opp = rally_metrics(x.loc[x["server"] != p, "rally_count"])
            for split, val in (("all", allm), ("focal_serving", own), ("opp_serving", opp)):
                rows.append({"match_id": mid, "player": p, "split": split, **val})
    return pd.DataFrame(rows)


# ---------- case outputs ----------

def case_value(pp: pd.DataFrame, mid: str, server_name: pd.Series, who: str | None, rng) -> dict:
    """Metrics with CIs for a case match; who = name of the server to keep, or None for all points."""
    r = pp.loc[pp["match_id"] == mid]
    if who is not None:
        r = r.loc[server_name.loc[r.index] == who]
    vals = r["rally_count"].to_numpy(dtype=float)
    met = rally_metrics(vals)
    lo, hi = boot_mean_ci(vals, rng)
    wlo, whi = wilson(int((vals <= SHORT).sum()), len(vals))
    return {**met, "mean_rally_ci": [lo, hi], "within3_ci": [float(wlo), float(whi)]}


def build_baseline(pm: pd.DataFrame, m: pd.DataFrame, focal: str, exclude: str, surface: str | None,
                   split: str, rng) -> dict:
    ids = m.loc[((m["player1"] == focal) | (m["player2"] == focal)) & (m["match_id"] != exclude)]
    if surface:
        ids = ids.loc[ids["surface"] == surface]
    x = pm.loc[pm["match_id"].isin(set(ids["match_id"])) & (pm["player"] == focal) & (pm["split"] == split)]
    x = x.merge(ids[["match_id", "player1", "player2", "surface", "round", "tournament", "year", "winner"]], on="match_id")
    x = x.dropna(subset=["mean_rally"])
    out = {"n_matches": int(len(x)), "insufficient": len(x) < MIN_BASE}
    for met in METRICS:
        v = x[met].to_numpy(dtype=float)
        lo, hi = boot_mean_ci(v, rng)
        out[met] = {"mean": float(v.mean()) if len(v) else None, "sd": float(v.std(ddof=1)) if len(v) > 1 else None,
                    "ci": [lo, hi]}
    out["matches"] = [{"match_id": r.match_id, "opponent": r.player2 if r.player1 == focal else r.player1,
                       "event": f"{r.year} {r.tournament} {r.round}", "surface": r.surface, "won": r.winner == focal,
                       "n_points": int(r.n_points), "mean_rally": round(r.mean_rally, 4), "within3": round(r.within3, 4)}
                      for r in x.itertuples()]
    return out


def rnd(obj):
    """Round floats for a compact JSON."""
    if isinstance(obj, float):
        return round(obj, 4)
    if isinstance(obj, dict):
        return {k: rnd(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [rnd(v) for v in obj]
    return obj


def describe(case: pd.Series, und: str, fav: str, res: dict) -> str:
    c = res["case"]["all"]
    b = res["baselines"]["favourite_all"]["all"]
    z = b["z"]["mean_rally"]
    zs = f"z = {z:+.1f}" if z is not None else "no z"
    return (f"In this charted match, {und} (#{int(case['und_rank'])}) and {fav} (#{int(case['fav_rank'])}) played "
            f"{c['mean_rally']:.1f} shots per point and {c['within3']:.0%} of points were over within 3 shots; "
            f"{fav}'s other charted matches averaged {b['mean_rally']['mean']:.1f} shots ({zs}) and "
            f"{b['within3']['mean']:.0%} within 3 shots (z = {b['z']['within3']:+.1f}).")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="first case match only, print, write nothing")
    args = ap.parse_args()
    rng = np.random.default_rng(SEED)

    m = pd.read_csv(SHARED / "matches_mcp.csv")
    cases = pd.read_csv(SHARED / "case_matches.csv")
    cases = cases.loc[cases["role"] == "underdog"]
    if args.dry:
        cases = cases.head(1)
    pp = load_points()
    pm = player_match_metrics(pp.loc[pp["match_id"].isin(set(m["match_id"]))], m)

    print("=== 3.2b upset tempo verification report ===")
    for _, case in cases.iterrows():
        mid = case["match_id"]
        row = m.loc[m["match_id"] == mid].iloc[0]
        und, fav = underdog_favourite(row)
        case = case.copy()
        case["und_rank"] = row["winner_rank"] if und == row["winner"] else row["loser_rank"]
        case["fav_rank"] = row["winner_rank"] if fav == row["winner"] else row["loser_rank"]
        gap = abs(case["und_rank"] - case["fav_rank"])
        cp = pp.loc[pp["match_id"] == mid]
        server_name = pd.Series(np.where(cp["Svr"] == 1, row["player1"], row["player2"]), index=cp.index)

        res = {"case": {"all": case_value(pp, mid, server_name, None, rng),
                        "underdog_serving": case_value(pp, mid, server_name, und, rng),
                        "favourite_serving": case_value(pp, mid, server_name, fav, rng)},
               "baselines": {}}
        # Baseline splits are from the focal player's view; map them onto the case's underdog/favourite splits.
        plans = {"favourite_all": (fav, None, {"favourite_serving": "focal_serving", "underdog_serving": "opp_serving"}),
                 "favourite_surface": (fav, row["surface"], {"favourite_serving": "focal_serving", "underdog_serving": "opp_serving"}),
                 "underdog_all": (und, None, {"underdog_serving": "focal_serving", "favourite_serving": "opp_serving"})}
        for name, (focal, surface, mapping) in plans.items():
            res["baselines"][name] = {"focal": focal, "surface": surface}
            for split in SPLITS:
                bl = build_baseline(pm, m, focal, mid, surface, mapping.get(split, "all"), rng)
                base_vals = {met: [x[met] for x in bl["matches"]] for met in METRICS}
                bl["z"] = {met: (None if bl["insufficient"] else z_score(res["case"][split][met], base_vals[met])) for met in METRICS}
                res["baselines"][name][split] = bl

        summary = describe(case, und, fav, res)
        data = rnd({
            "summary": summary,
            "match": {"match_id": mid, "label": case["label"], "event": f"{row['year']} {row['tournament']} {row['round']}",
                      "underdog": und, "favourite": fav, "underdog_rank": int(case["und_rank"]), "favourite_rank": int(case["fav_rank"]),
                      "rank_gap": int(gap), "winner": row["winner"], "score": row.get("score"),
                      "below_upset_threshold": bool(gap < UPSET_GAP), "upset_threshold": UPSET_GAP},
            "facets": {"gender": row["gender"], "surface": row["surface"], "tier": row["tier"]},
            "meta": {"sample": "C (case match) vs M (baselines)", "period": "2024–2025",
                     "rally_length": "MCP rally_count: shots incl. the serve, excl. the error shot; double fault = 0",
                     "within3": f"share of points with rally_count <= {SHORT} (double faults included)",
                     "z": f"(case - baseline mean) / baseline sd over matches; null if < {MIN_BASE} baseline matches",
                     "ci_case": f"mean: bootstrap over points (B = {B}); share: Wilson 95%",
                     "ci_baseline": f"bootstrap 95% over baseline matches (B = {B}, seed {SEED})",
                     "baselines": {"favourite_all": "the favourite's other charted matches",
                                   "favourite_surface": "the favourite's other charted matches on this surface",
                                   "underdog_all": "the underdog's own other charted matches"},
                     "generated_by": "src/ch3_upset_tempo.py"},
            "splits": SPLITS,
            **res,
        })

        # Report
        c = res["case"]
        weighted = (c["underdog_serving"]["mean_rally"] * c["underdog_serving"]["n_points"]
                    + c["favourite_serving"]["mean_rally"] * c["favourite_serving"]["n_points"]) / c["all"]["n_points"]
        in_base = any(x["match_id"] == mid for b in res["baselines"].values() for s in SPLITS for x in b[s]["matches"])
        print(f"\n{mid}\n  underdog {und} (#{int(case['und_rank'])}), favourite {fav} (#{int(case['fav_rank'])}), gap {int(gap)}"
              f"{' < ' + str(UPSET_GAP) + ' (below upset threshold)' if gap < UPSET_GAP else ''}")
        print(f"  points used {c['all']['n_points']} of n_points_parsed {case['n_points_parsed']}; split sum "
              f"{c['underdog_serving']['n_points'] + c['favourite_serving']['n_points']}; weighted mean check "
              f"{abs(weighted - c['all']['mean_rally']) < 1e-9}; case match in a baseline: {in_base}")
        for s in SPLITS:
            print(f"  [{s}] case mean_rally {c[s]['mean_rally']:.2f}, within3 {c[s]['within3']:.1%}")
            for name in BASELINES:
                bl = res["baselines"][name][s]
                mr, w3 = bl["mean_rally"]["mean"], bl["within3"]["mean"]
                zr, zw = bl["z"]["mean_rally"], bl["z"]["within3"]
                print(f"      {name:18s} n={bl['n_matches']:2d}{' INSUFFICIENT' if bl['insufficient'] else ''}"
                      f"  mean_rally {mr if mr is None else round(mr, 2)} z={zr if zr is None else round(zr, 2)}"
                      f"  within3 {w3 if w3 is None else round(w3, 3)} z={zw if zw is None else round(zw, 2)}")
        print(f"  summary: {summary}")
        if args.dry:
            print("dry run: nothing written")
            continue
        out = OUT_DIR / f"upset_deviation_{mid}.json"
        out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        out.with_suffix(".md").write_text(md_text(data))
        print(f"  size {out.stat().st_size / 1024:.0f} KB -> {out.name}")
    return 0


def md_text(d: dict) -> str:
    mt = d["match"]
    fb = d["baselines"]
    note = (f"\n**Note:** the rank gap is {mt['rank_gap']}, below the upset threshold of {mt['upset_threshold']}, so "
            f"`matches_mcp.is_upset` is False; the match is in the case list as an underdog win.\n" if mt["below_upset_threshold"] else "")
    return f"""# upset_deviation_{mt['match_id']}.json

Data for **Figure 3.2b — Did the underdogs change the tempo?** Generated by `src/ch3_upset_tempo.py`
(log: `Data/interim/logs/ch3_upset_tempo.log`; tests: `tests/test_ch3_tempo.py`).

## Match (sample C)
{mt['event']}: underdog **{mt['underdog']}** (#{mt['underdog_rank']}) v favourite **{mt['favourite']}**
(#{mt['favourite_rank']}), rank gap {mt['rank_gap']}; winner {mt['winner']}.
{note}
## Definitions
- Rally length: {d['meta']['rally_length']}. Mean over the points of the match.
- Within 3 shots: {d['meta']['within3']}.
- Splits: `all` points, `underdog_serving`, `favourite_serving` (server from `Svr`, mapped to names).
- Case CIs: {d['meta']['ci_case']}.
- Baselines (from M, 2024–2025, this match excluded):
  `favourite_all` ({fb['favourite_all']['all']['n_matches']} matches), `favourite_surface`
  ({d['facets']['surface']}, {fb['favourite_surface']['all']['n_matches']} matches), `underdog_all`
  ({fb['underdog_all']['all']['n_matches']} matches). For a baseline match, "favourite serving" means the focal
  player served and "underdog serving" means their opponent served. Baseline CI: {d['meta']['ci_baseline']}.
- z: {d['meta']['z']}. `insufficient` = fewer than 3 baseline matches.

## Fields
- `summary`, `match` (ids, names, ranks, gap, winner, score, below_upset_threshold), `facets`, `meta`, `splits`.
- `case[split]`: n_points, mean_rally, mean_rally_ci, within3, within3_ci.
- `baselines[name]`: focal, surface, and per split: n_matches, insufficient, mean_rally / within3
  (mean, sd, ci), z (mean_rally, within3), matches[] (match_id, opponent, event, surface, won, n_points,
  mean_rally, within3).

## Caveats
In charted matches only (volunteer-annotated, skewed to popular players and late rounds). One match against a
handful of baseline matches: z-scores describe how unusual the tempo was, not what caused it. Rally length
depends on both players, and on surface and conditions. Licence CC BY-NC-SA 4.0 — Jeff Sackmann / Tennis Abstract.
"""


if __name__ == "__main__":
    sys.exit(main())
