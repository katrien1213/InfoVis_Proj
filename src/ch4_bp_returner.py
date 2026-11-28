"""4.2d data: the returner on break points (sample H).

First serves incl. faults, Hawk-Eye break-point flag (as 4.2c). Two questions:
  (1) server outcomes  ace rate, unreturned rate (rally length 1, server won), points won. Unit = server x match, so
                       the opponent is fixed; units need >= MIN_BP break-point first serves.
  (2) returner         on first serves that landed in: return contact depth (|x| - 11.885 m, + = behind the baseline),
                       lateral distance from the centre line, return depth (11.885 - |x| of the return bounce, from the
                       server's baseline; returns in play), return-in rate (rally length >= 2 among first serves in that
                       were not aces). Unit = returner x match (the same serves as (1), seen from the other side).
  (3) score control    30-40 and returner advantage vs 30-30 and deuce, repeating (1) and (2).
Each metric is given two ways:
  naive   pooled rate or mean on break points - on other points, over all first serves
  paired  per unit (break points - other points), averaged over units
CIs: cluster bootstrap 95% resampling matches (B = 1000, seed 42), by re-weighting per-match sums.

Return contact = `serve_return_impact_x/y`, the hit of the return stroke (the same idea as 1.1b's "opponent's
receiving position"); return bounce = `serve_return_bounce_x/y`. Which end the server is at comes from
`x_ball_serve_impact` (else the serve bounce), as in 4.1a.

Output: Data/processed/ch4/he_bp_returner.json (+ .md)
Run:    python src/ch4_bp_returner.py          (full)
        python src/ch4_bp_returner.py --dry 3  (3 matches, threshold 1, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch4_bp_decomp import diff_ci, ratio_ci, resample_counts  # noqa: E402
from ch4_bp_serve_outcomes import classify, score_control  # noqa: E402
from ch4_serve_pressure import display_name  # noqa: E402
from ch4_serve_speed import parse_speed, rnd  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch4" / "he_bp_returner.json"

BASELINE, MIN_BP, SEED = 11.885, 5, 42
GENDERS = ["all", "M", "W"]
SERVER_METRICS = [("ace", "Aces", "share"), ("unret", "Unreturned first serves", "share"), ("won", "Server's points won", "share")]
RETURNER_METRICS = [("contact_depth", "Return contact behind the baseline", "m"), ("contact_lateral", "Return contact from the centre line", "m"),
                    ("return_depth", "Return landing, from the server's baseline", "m"), ("return_in", "Returns in play", "share")]
COLS = ["set_num", "game_num", "point_num", "serve_num", "server_id", "point_winner_id", "is_ace", "point_end_type", "rally_length",
        "is_fault", "is_break_point", "server_score", "returner_score", "is_tiebreak", "serve_dir", "serve_speed_kph",
        "x_ball_serve_impact", "x_serve_bounce", "serve_return_impact_x", "serve_return_impact_y", "serve_return_bounce_x", "serve_return_bounce_y"]


# ---------- pure helpers (tested) ----------

def server_end(x_impact: float, x_bounce: float) -> float:
    """+1 / -1: the end the server hits from (the serve bounces on the other end)."""
    if pd.notna(x_impact) and x_impact != 0:
        return float(np.sign(x_impact))
    return float(-np.sign(x_bounce)) if pd.notna(x_bounce) and x_bounce != 0 else np.nan


def return_geometry(end: float, rx: float, ry: float, bx: float, rally: float) -> dict:
    """Contact depth (+ = behind the returner's baseline), lateral distance, and return depth from the server's baseline."""
    out = {"contact_depth": np.nan, "contact_lateral": np.nan, "return_depth": np.nan}
    if np.isnan(end):
        return out
    if pd.notna(rx) and np.sign(rx) == -end:          # contact on the returner's half only
        out["contact_depth"] = abs(rx) - BASELINE
        out["contact_lateral"] = abs(ry) if pd.notna(ry) else np.nan
    if pd.notna(bx) and np.sign(bx) == end and pd.notna(rally) and rally >= 2:   # return landed on the server's half
        out["return_depth"] = BASELINE - abs(bx)
    return out


def unit_paired(df: pd.DataFrame, unit: list[str], flag: str, metric: str) -> pd.DataFrame:
    """Per unit: mean of metric on flag True (b) and False (a), and b - a; units need both sides."""
    x = df.dropna(subset=[metric])
    g = x.groupby(unit + [flag])[metric].agg(["mean", "size"]).unstack(flag)
    g.columns = [f"{a}_{'b' if b else 'a'}" for a, b in g.columns]
    g = g.dropna()
    return g.assign(diff=g["mean_b"] - g["mean_a"]).reset_index()


# ---------- loading ----------

def load(dry: int) -> tuple[pd.DataFrame, dict]:
    he = pd.read_csv(SHARED / "matches_he.csv", dtype={"player1_id": str, "player2_id": str})
    if dry:
        he = he.head(dry)
    frames = []
    for r in he.itertuples():
        p = pd.read_csv(RAW / f"{r.match_id}_pbp.csv", usecols=lambda c: c in COLS,
                        dtype={"server_id": str, "point_winner_id": str, "serve_speed_kph": str})
        for c in COLS:
            if c not in p:
                p[c] = np.nan
        p = p.dropna(subset=["set_num", "game_num", "point_num"])
        p["pk"] = p["set_num"].astype(int) * 1_000_000 + p["game_num"].astype(int) * 1_000 + p["point_num"].astype(int)
        p["winner"] = p["pk"].map(p.dropna(subset=["point_winner_id"]).groupby("pk")["point_winner_id"].last())
        ids = {r.player1_id: display_name(r.player1), r.player2_id: display_name(r.player2)}
        p["returner"] = p["server_id"].map({r.player1_id: r.player2_id, r.player2_id: r.player1_id})   # never trusts row order
        p["server_label"], p["returner_label"] = p["server_id"].map(ids), p["returner"].map(ids)
        p["match_id"], p["gender"] = r.match_id, r.gender
        frames.append(p)
    d = pd.concat(frames, ignore_index=True)
    f = d.loc[d["serve_num"] == 1].copy()
    f["won"] = np.where(f["winner"].isna(), np.nan, (f["winner"] == f["server_id"]).astype(float))
    cl = pd.DataFrame([classify(a, b, c, e, w == 1) for a, b, c, e, w in zip(f["is_fault"], f["is_ace"], f["rally_length"], f["point_end_type"], f["won"])], index=f.index)
    f = f.join(cl)
    f["bp"] = f["is_break_point"].astype(str) == "True"
    f["score_ctrl"] = [score_control(s, r, t == 1) for s, r, t in zip(f["server_score"], f["returner_score"], f["is_tiebreak"])]
    f["end"] = [server_end(a, b) for a, b in zip(f["x_ball_serve_impact"], f["x_serve_bounce"])]
    inn = f["is_fault"] == 0
    geo = pd.DataFrame([return_geometry(e, rx, ry, bx, rl) if i else {"contact_depth": np.nan, "contact_lateral": np.nan, "return_depth": np.nan}
                        for i, e, rx, ry, bx, rl in zip(inn, f["end"], f["serve_return_impact_x"], f["serve_return_impact_y"], f["serve_return_bounce_x"], f["rally_length"])],
                       index=f.index)
    f = f.join(geo)
    f["return_in"] = np.where(inn & f["ok"].astype(bool) & (f["ace"] == 0), (f["rally_length"] >= 2).astype(float), np.nan)
    f.loc[~f["ok"].astype(bool), ["ace", "unret"]] = np.nan
    speed = parse_speed(f["serve_speed_kph"])
    cd = f.loc[inn, "contact_depth"].dropna()
    checks = {
        "first_serves": int(len(f)), "bp_first_serves": int(f["bp"].sum()), "bp_first_in": int((f["bp"] & inn).sum()),
        "bp_first_in_with_direction_4_1a": int((f["bp"] & inn & f["serve_dir"].notna()).sum()),
        "bp_first_in_with_direction_and_speed_4_2c": int((f["bp"] & inn & f["serve_dir"].notna() & speed.between(80, 260)).sum()),
        "missing_contact_first_in": round(float(f.loc[inn, "serve_return_impact_x"].isna().mean()), 4),
        "missing_contact_return_in_play": round(float(f.loc[inn & (f["rally_length"] >= 2), "serve_return_impact_x"].isna().mean()), 4),
        "contact_on_server_half": int((inn & f["serve_return_impact_x"].notna() & (np.sign(f["serve_return_impact_x"]) == f["end"])).sum()),
        "contact_depth_quantiles_1_25_50_75_99": [round(float(v), 2) for v in np.percentile(cd, [1, 25, 50, 75, 99])] if len(cd) else None,
        "contact_outside_2m_in_5m_behind": int(((cd < -2) | (cd > 5)).sum()), "contact_n": int(len(cd)),
        "unidentifiable_outcomes_first_in": int((inn & ~f["ok"].astype(bool)).sum()),
    }
    f["server"] = f["server_id"]
    return f, checks


# ---------- analysis ----------

def estimates(f: pd.DataFrame, flag: str, unit: list[str], metrics: list, min_b: int, perspective: str, comparison: str, rng) -> tuple[list[dict], pd.DataFrame]:
    """Naive (all serves) and paired (qualifying units) estimates for each metric and gender facet."""
    nb = f.groupby(unit)[flag].sum()
    na = f.groupby(unit)[flag].apply(lambda s: int((~s.astype(bool)).sum()))
    keep = nb[(nb >= min_b) & (na >= 1)].index
    fu = f.set_index(unit).loc[lambda t: t.index.isin(keep)].reset_index()
    rows, detail = [], []
    for k, label, unit_kind in metrics:
        pu = unit_paired(fu, unit, flag, k)
        pu = pu.merge(f.drop_duplicates(unit)[unit + ["gender"]], on=unit)
        detail.append(pu.assign(metric=k))
        for g in GENDERS:
            sel = f.loc[((f["gender"] == g) | (g == "all")) & f[k].notna()]
            matches = sorted(sel["match_id"].unique())
            if not matches:
                continue
            C = resample_counts(len(matches), rng)
            by = lambda m: sel.loc[sel[flag].astype(bool) == m].groupby("match_id")[k].agg(["sum", "size"]).reindex(matches, fill_value=0)  # noqa: E731
            b, a = by(True), by(False)
            nb_, db_, na_, da_ = b["sum"].to_numpy(float), b["size"].to_numpy(float), a["sum"].to_numpy(float), a["size"].to_numpy(float)
            naive = {"value_b": nb_.sum() / db_.sum() if db_.sum() else None, "value_a": na_.sum() / da_.sum() if da_.sum() else None}
            naive["diff"] = None if None in naive.values() else naive["value_b"] - naive["value_a"]
            rows.append({"comparison": comparison, "perspective": perspective, "metric": k, "label": label, "unit_kind": unit_kind, "gender": g,
                         "mode": "naive", **naive, "ci": list(diff_ci(C, na_, da_, nb_, db_)), "n_b": int(db_.sum()), "n_a": int(da_.sum()),
                         "n_matches": len(matches)})
            pg = pu.loc[(pu["gender"] == g) | (g == "all")]
            pm = sorted(pg["match_id"].unique())
            if not len(pm):
                continue
            Cp = resample_counts(len(pm), rng)
            s = pg.groupby("match_id").agg(d=("diff", "sum"), n=("diff", "size"), b=("mean_b", "sum"), a=("mean_a", "sum")).reindex(pm, fill_value=0)
            n = s["n"].to_numpy(float)
            rows.append({"comparison": comparison, "perspective": perspective, "metric": k, "label": label, "unit_kind": unit_kind, "gender": g,
                         "mode": "paired", "value_b": float(s["b"].sum() / n.sum()), "value_a": float(s["a"].sum() / n.sum()),
                         "diff": float(s["d"].sum() / n.sum()), "ci": list(ratio_ci(Cp, s["d"].to_numpy(float), n)),
                         "n_units": int(n.sum()), "n_matches": len(pm)})
    return rows, pd.concat(detail, ignore_index=True)


def sig(r: dict | None) -> bool:
    return bool(r and r["ci"][0] is not None and (r["ci"][0] > 0 or r["ci"][1] < 0))


def summary_text(results: list[dict]) -> str:
    get = lambda c, p, k, mode: next((r for r in results if r["comparison"] == c and r["perspective"] == p and r["metric"] == k  # noqa: E731
                                      and r["gender"] == "all" and r["mode"] == mode), None)
    pp = lambda v: f"{v * 100:+.1f} pp".replace("-", "−")  # noqa: E731
    cm = lambda v: f"{v * 100:+.0f} cm".replace("-", "−")  # noqa: E731
    ci = lambda r, f: f"[{f(r['ci'][0])}, {f(r['ci'][1])}]"  # noqa: E731
    a, u = get("bp", "server", "ace", "paired"), get("bp", "server", "unret", "paired")
    an, un = get("bp", "server", "ace", "naive"), get("bp", "server", "unret", "naive")
    still = lambda r: "still falls significantly" if sig(r) and r["diff"] < 0 else "no longer differs significantly" if not sig(r) else "rises"  # noqa: E731
    parts = [f"In Hawk-Eye matches, within the same match (same opponent) the ace rate on break points {still(a)} ({pp(a['diff'])} {ci(a, pp)}; "
             f"naive {pp(an['diff'])}) and the rate of unreturned first serves {still(u)} ({pp(u['diff'])} {ci(u, pp)}; naive {pp(un['diff'])})."]
    moves = []
    for k, lab_pos, lab_neg in (("contact_depth", "stands further back", "stands closer in"), ("contact_lateral", "makes contact wider", "makes contact nearer the centre"),
                                ("return_depth", "returns shorter", "returns deeper")):
        r = get("bp", "returner", k, "paired")
        if sig(r):
            moves.append(f"{lab_pos if r['diff'] > 0 else lab_neg} ({cm(r['diff'])} {ci(r, cm)})")
    ri = get("bp", "returner", "return_in", "paired")
    if sig(ri):
        moves.append(f"puts {'more' if ri['diff'] > 0 else 'fewer'} returns in play ({pp(ri['diff'])} {ci(ri, pp)})")
    joined = moves[0] if len(moves) == 1 else ", ".join(moves[:-1]) + " and " + moves[-1] if moves else ""
    parts.append(f" On break points the returner {joined}." if moves else
                 " The returner's contact position, return depth and return-in rate show no significant change within the same match.")
    sw = get("score", "server", "won", "paired")
    if sw and sig(sw) and sw["diff"] > 0:
        parts.append(f" The same-match score control for points won ({pp(sw['diff'])}) is biased by construction and not read as an effect: "
                     "a match qualifies by reaching 30-40 / advantage-out often, which happens when the server loses 30-30 and deuce points.")
    return "".join(parts)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", type=int, default=0)
    args = ap.parse_args()
    min_b = 1 if args.dry else MIN_BP
    rng = np.random.default_rng(SEED)
    f, checks = load(args.dry)
    inn = f["is_fault"] == 0
    results, details = [], []
    for comparison in ("bp", "score"):
        base = f if comparison == "bp" else f.loc[f["score_ctrl"].notna()].assign(score_bp=lambda t: t["score_ctrl"] == "bp")
        flag = "bp" if comparison == "bp" else "score_bp"
        r1, d1 = estimates(base, flag, ["match_id", "server"], SERVER_METRICS, min_b, "server", comparison, rng)
        r2, d2 = estimates(base.loc[inn.reindex(base.index, fill_value=False)], flag, ["match_id", "returner"], RETURNER_METRICS, min_b, "returner", comparison, rng)
        results += r1 + r2
        details += [d1.assign(perspective="server", comparison=comparison), d2.assign(perspective="returner", comparison=comparison)]
    labels = f.drop_duplicates(["match_id", "server"]).set_index(["match_id", "server"])[["server_label", "returner_label", "returner"]]
    det = pd.concat(details, ignore_index=True)
    units = []
    for r in det.itertuples():
        key_player = r.server if r.perspective == "server" else r.returner
        units.append({"comparison": r.comparison, "perspective": r.perspective, "metric": r.metric, "match_id": r.match_id,
                      "player": key_player, "gender": r.gender, "n_b": int(r.size_b), "n_a": int(r.size_a), "mean_b": float(r.mean_b),
                      "mean_a": float(r.mean_a), "diff": float(r.diff)})
    names = {**{sid: lab for sid, lab in zip(f["server"], f["server_label"])}, **{rid: lab for rid, lab in zip(f["returner"], f["returner_label"])}}
    summary = summary_text(results) if not args.dry else "dry run"
    checks["units"] = {f"{c}/{p}": int(det.loc[(det["comparison"] == c) & (det["perspective"] == p)].drop_duplicates(["match_id", "server" if p == "server" else "returner"]).shape[0])
                       for c in ("bp", "score") for p in ("server", "returner")}
    data = rnd({
        "summary": summary,
        "meta": {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros singles", "period": "2019–2021",
                 "matches": int(f["match_id"].nunique()), "unit_server": "server × match (fixed opponent)", "unit_returner": "returner × match",
                 "min_bp": f">= {min_b} break-point first serves in the match (score control: >= {min_b} on the 30-40 / AD-out side)",
                 "score_paired_caveat": ("score control, paired: units are selected by reaching 30-40 / AD-out at least MIN_BP times, which happens "
                                         "after the server loses 30-30 / deuce points, so the comparison points are tilted toward points the server lost "
                                         "(biased by construction, most for points won; the break-point comparison is affected far less because "
                                         "its comparison set is every other point of the match)"),
                 "modes": {"naive": "pooled over all first serves: break points − other points", "paired": "per unit (break points − other points), averaged over units"},
                 "definitions": {"ace": "is_ace on a first serve in; per first serve incl. faults", "unret": "server won with rally length 1 (ace, serve winner or return error)",
                                 "won": "server won the point", "contact_depth": "|return contact x| − 11.885 m (+ = behind the returner's baseline); first serves in",
                                 "contact_lateral": "|return contact y| (m from the centre line)", "return_depth": "11.885 − |return bounce x| (m from the server's baseline); returns in play",
                                 "return_in": "rally length ≥ 2 among first serves in that were not aces"},
                 "ci_method": "cluster bootstrap 95% resampling matches (B = 1000, seed 42)", "checks": checks, "generated_by": "src/ch4_bp_returner.py"},
        "metrics": {"server": [{"key": k, "label": l, "unit": u} for k, l, u in SERVER_METRICS],
                    "returner": [{"key": k, "label": l, "unit": u} for k, l, u in RETURNER_METRICS]},
        "facets": {"gender": GENDERS, "comparison": ["bp", "score"], "mode": ["naive", "paired"]},
        "results": results, "names": names, "units": units,
    })
    print("=== 4.2d returner on break points ===")
    print(json.dumps(rnd(checks), ensure_ascii=False))
    for r in results:
        if r["gender"] == "all":
            f_ = (lambda v: f"{v * 100:+.2f}pp") if r["unit_kind"] == "share" else (lambda v: f"{v * 100:+.1f}cm")
            print(f"  [{r['comparison']:5s} {r['perspective']:8s} {r['mode']:6s}] {r['metric']:15s} {f_(r['diff'])} [{f_(r['ci'][0]) if r['ci'][0] is not None else '—'}, "
                  f"{f_(r['ci'][1]) if r['ci'][1] is not None else '—'}] n={r.get('n_units', r.get('n_b'))}")
    print("summary:", summary)
    if args.dry:
        print("dry run: nothing written")
        return 0
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
