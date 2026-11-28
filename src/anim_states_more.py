"""Slider states for the round-2 animation layers (animation.md: 2.1, 1.1(b), 1.1(c), 1.2, 2.3, 3.3, 4.3 option).

Round 1 (src/anim_states.py) only reshaped processed files. These states need the point- or shot-level tables, so
this script reuses the loaders of the scripts that produced each figure (nothing is re-implemented):
  2.1    ch1/angle_states.json               ch1_wide_angles.shot_features_all on shots_he.parquet; 2° angle bins
  1.1(b) ch2/minimax_shuffle_states.json     ch2_serve_minimax loaders + equal_rates_test; one payoff shuffle per unit
  1.1(c) ch2/runs_example_sequences.json     ch2_serve_minimax.mcp_serves + runs_z; three example sequences
  1.2    ch2/winstay_states.json             ch2_repeat_switch.first_serves/make_pairs; break point × previous point test
  2.3    ch2/diversity_states.json           diversity_vs_winrate.csv (residuals already there)
  3.3    ch3/skill_tactics_tier_states.json  radar.json tiers + ch3_skill_tactics.metric_tables
  4.3    ch4/he_returner_score_states.json   ch4_bp_returner.load; return contact depth by score (optional mode)
4.1 and 4.3's main slider read mcp_bp_decomp.json and he_bp_returner.json directly (no new file).

Run:  python src/anim_states_more.py --trial      (3 matches per source, outputs to Data/interim/trial/)
      python src/anim_states_more.py [--only 2.1,1.1b,...]
Seed 42 everywhere; bootstrap B = 1000.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "Data" / "processed"
INTERIM = ROOT / "Data" / "interim"
SEED, B, MASK_N = 42, 1000, 30
SCRIPT = "src/anim_states_more.py"
OUT = {"2.1": PROC / "ch1" / "angle_states.json", "1.1b": PROC / "ch2" / "minimax_shuffle_states.json",
       "1.1c": PROC / "ch2" / "runs_example_sequences.json", "1.2": PROC / "ch2" / "winstay_states.json",
       "2.3": PROC / "ch2" / "diversity_states.json", "3.3": PROC / "ch3" / "skill_tactics_tier_states.json",
       "4.3s": PROC / "ch4" / "he_returner_score_states.json"}


def r4(v, d=4):
    if v is None:
        return None
    v = float(v)
    return None if not np.isfinite(v) else round(v, d)


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# =====================================================================================================
# 2.1 angle states
# =====================================================================================================

BIN_DEG, MAX_POINTS = 2.0, 300


def angle_bins(abs_angle: pd.Series) -> np.ndarray:
    """2° edges from 0 to the 99th percentile (rounded up to a whole bin); wider shots join the last bin."""
    top = np.ceil(np.quantile(abs_angle, 0.99) / BIN_DEG) * BIN_DEG
    return np.arange(0, top + BIN_DEG / 2, BIN_DEG)


def build_angles(trial: bool) -> dict:
    import ch1_wide_angles as W
    from cluster_boot import METHOD, percentile_ci, replicate_ratios
    cols = ["match_id", "point_key", "strike_index", "hitter_id", "hitter_won_point", "flipped", "hit_x", "hit_y", "n_hit_x",
            "n_hit_y", "n_bounce_x", "n_bounce_y", "n_net_x", "n_net_y", "point_end_type", "depth_zone", "lateral_zone"]
    s = pd.read_parquet(INTERIM / "shots_he.parquet", columns=cols)
    if trial:
        s = s.loc[s["match_id"].isin(s["match_id"].drop_duplicates().head(3))]
    he = pd.read_csv(PROC / "shared" / "matches_he.csv", usecols=["match_id", "gender", "tournament"])
    f, counts = W.shot_features_all(s)
    f = f.merge(he[["match_id", "gender"]], on="match_id", how="left")
    log(f"2.1: {len(f)} shots")

    # Check against Figure 2.1: the same features cut into its quintiles reproduce its pooled won rate.
    exact, edges_q, labels = W.quintiles(f["abs_angle_deg"])
    fig = json.loads((PROC / "ch1" / "he_angle_bins.json").read_text())
    q = pd.cut(f["abs_angle_deg"], exact, labels=labels, include_lowest=True).astype(str)
    won_q = f.groupby(q)["hitter_won"].mean()
    fig_won = {r["bin"]: r["won_rate"] for r in fig["rows"] if r["gender"] == "all" and r["surface"] == "all" and r.get("band", "all") == "all"}
    check = {"shots": int(len(f)), "fig_shots": fig["meta"]["shots"], "edges": edges_q, "fig_edges": fig["edges_deg"],
             "max_abs_won_diff_vs_fig": None if trial else float(max(abs(won_q[b] - fig_won[b]) for b in labels))}

    edges = angle_bins(f["abs_angle_deg"])
    nb = len(edges) - 1
    f["abin"] = np.clip(np.digitize(f["abs_angle_deg"], edges[1:-1]), 0, nb - 1)
    # Mirror the opponent's lateral position onto the side the ball went (+ = toward where the ball was hit),
    # so every bin's cloud moves toward the same sideline.
    f["opp_side_m"] = f["opp_lateral_m"] * np.sign(f["angle_deg"]).replace(0, 1)
    rng = np.random.default_rng(SEED)
    cells, points = [], []
    for g in ("all", "M", "W"):
        sub = f.loc[(f["gender"] == g) | (g == "all")]
        matches = sorted(sub["match_id"].unique())
        agg = sub.assign(dist=sub["opp_from_centre_m"].fillna(0.0), tracked=sub["next_tracked"].astype(float)).groupby(
            ["match_id", "abin"]).agg(n=("hitter_won", "size"), won=("hitter_won", "sum"), opp_error=("opp_error", "sum"),
                                      own_error=("own_error", "sum"), dist=("dist", "sum"), tracked=("tracked", "sum"))

        def mat(c):
            return agg[c].unstack("abin", fill_value=0).reindex(index=matches, columns=range(nb), fill_value=0).to_numpy(float)
        n, tracked = mat("n"), mat("tracked")
        res = {}
        for k in ("won", "opp_error", "own_error"):
            reps = replicate_ratios(mat(k), n)
            lo, hi = percentile_ci(reps)
            res[k] = (mat(k).sum(0) / np.where(n.sum(0) > 0, n.sum(0), np.nan), lo, hi)
        dreps = replicate_ratios(mat("dist"), tracked)
        dlo, dhi = percentile_ci(dreps)
        tr = sub.loc[sub["next_tracked"]]
        med = tr.groupby("abin")["opp_from_centre_m"].median()
        mdepth = tr.groupby("abin")["opp_depth_m"].median()
        mside = tr.groupby("abin")["opp_side_m"].median()
        for i in range(nb):
            ntot = int(n[:, i].sum())
            cells.append({"gender": g, "bin": i, "lo_deg": float(edges[i]), "hi_deg": float(edges[i + 1]), "n": ntot,
                          "n_tracked": int(tracked[:, i].sum()), "masked": ntot < MASK_N,
                          "median_from_centre_m": r4(med.get(i), 3), "median_depth_m": r4(mdepth.get(i), 3), "median_side_m": r4(mside.get(i), 3),
                          "mean_from_centre_m": r4(mat("dist")[:, i].sum() / tracked[:, i].sum(), 3) if tracked[:, i].sum() else None,
                          "mean_from_centre_ci": [r4(dlo[i], 3), r4(dhi[i], 3)],
                          **{f"{k}_rate": r4(v[0][i]) for k, v in res.items()},
                          **{f"{k}_ci": [r4(v[1][i]), r4(v[2][i])] for k, v in res.items()}})
            pool = tr.loc[tr["abin"] == i, ["opp_depth_m", "opp_side_m"]].dropna()
            take = pool if len(pool) <= MAX_POINTS else pool.sample(MAX_POINTS, random_state=rng.integers(1 << 31))
            points.append({"gender": g, "bin": i, "pts": [[round(float(a), 2), round(float(b), 2)] for a, b in take.to_numpy()]})
    first = next(c for c in cells if c["gender"] == "all" and c["bin"] == 0)
    last = next(c for c in cells if c["gender"] == "all" and c["bin"] == nb - 1)
    out_more = last["own_error_rate"] is not None and first["own_error_rate"] is not None and last["own_error_ci"][0] > first["own_error_ci"][1]
    captions = {
        "first": f"A straight shot: the opponent receives about {first['median_from_centre_m']:.1f} m from the centre.",
        "last": (f"The widest shots pull the opponent {last['median_from_centre_m']:.1f} m wide, yet the hitter wins "
                 + ("the same share of points" if abs(last["won_rate"] - first["won_rate"]) < 0.03 else f"{last['won_rate'] * 100:.0f}% of points (vs {first['won_rate'] * 100:.0f}%)")
                 + ("; more of these shots also land out." if out_more else "."))}
    m = fig["meta"]
    return {"summary": captions["first"] + " " + captions["last"],
            "meta": {"sample": "H", "description": m["description"], "period": m["period"], "matches": int(f["match_id"].nunique()),
                     "shots": int(len(f)), "shot_rule": m["shot_rule"], "angle": m["angle"],
                     "bins": f"{BIN_DEG:g}° bins of |angle| from 0 to the 99th percentile ({edges[-1]:g}°); wider shots are in the last bin",
                     "quintile_edges_deg": edges_q,
                     "distance": "opponent's next contact, |lateral| from the centre line (m); median = point estimate shown, mean with CI",
                     "points": f"up to {MAX_POINTS} random tracked next contacts per bin and facet (seed {SEED}); [depth from the net, lateral mirrored to the side the ball went] in m",
                     "rates": "won = hitter won the point; opp_error = opponent's next shot ended the point in an error; own_error = this shot was the hitter's error (out or net)",
                     "ci_method": METHOD, "captions": captions, "checks": check, "generated_by": SCRIPT},
            "facets": {"gender": ["all", "M", "W"]}, "edges_deg": [float(e) for e in edges], "cells": cells, "points": points}


# =====================================================================================================
# 1.1(b) shuffle states
# =====================================================================================================

P_BINS = 20


def build_shuffle(trial: bool) -> dict:
    import ch2_serve_minimax as SM
    from ch2_minimax_extras import unit_rows
    from anim_states import unit_id
    units_out, groups = [], []
    sources = {}
    for key, loader in (("he", SM.he_serves), ("mcp", SM.mcp_serves)):
        doc = json.loads((PROC / "ch2" / f"{key}_minimax_units.json").read_text())
        sv, _ = loader(3 if trial else 0)
        log(f"1.1b {key}: {len(sv)} serves")
        rng = np.random.default_rng(SEED)
        mism = 0
        for u in doc["units"]:
            g = unit_rows(sv, u)
            # Full run: the rebuilt unit must match 1.1 exactly. Trial (3 matches): exercise the code on what exists.
            if (len(g) != u["n"]) if not trial else (g["direction"].isin(["T"]).sum() == 0 or g["direction"].isin(["Wide"]).sum() == 0):
                mism += 1
                continue
            d = g["direction"].map({"T": 0, "Body": 1, "Wide": 2}).to_numpy()
            w = g["won"].to_numpy(bool)
            ws = rng.permutation(w)
            _, p_s, _ = SM.equal_rates_test(d, ws, rng)
            gap_s = abs(ws[d == 0].mean() - ws[d == 2].mean())
            units_out.append({"id": unit_id(u), "source": key, "label": u["server_label"], "gender": u["gender"],
                              "serve_no": u["serve_no"], "subset": u["subset"], "n": u["n"],
                              "p": [r4(u["p"]), r4(p_s)], "gap": [r4(u["gap"]), r4(gap_s)]})
        sources[key] = {"description": doc["meta"]["description"], "period": doc["meta"]["period"], "matches": doc["meta"]["matches"],
                        "units_skipped_not_rebuilt": mism}
        for grp in doc["groups"]:
            sel = [x for x in units_out if x["source"] == key and x["serve_no"] == grp["serve_no"] and x["subset"] == grp["subset"]
                   and (grp["gender"] == "all" or x["gender"] == grp["gender"])]
            if not sel:
                continue
            ps = np.array([x["p"] for x in sel], float)
            gs = np.array([x["gap"] for x in sel], float)
            hist = [np.histogram(ps[:, j], bins=P_BINS, range=(0, 1))[0].tolist() for j in (0, 1)]
            groups.append({"source": key, "serve_no": grp["serve_no"], "subset": grp["subset"], "gender": grp["gender"], "n_units": len(sel),
                           "hist": hist, "share_p05": [r4((ps[:, j] < 0.05).mean()) for j in (0, 1)],
                           "mean_gap": [r4(gs[:, j].mean()) for j in (0, 1)],
                           "fig_share_p05": grp.get("share_p05"), "fig_gap_mean": grp.get("gap_mean"),
                           "gap_mean_null_1000": grp.get("gap_mean_null"), "cal_share_p05": grp.get("cal_share_p05")})
    g0 = next(g for g in groups if g["source"] == "he" and g["serve_no"] == 1 and g["subset"] == "all" and g["gender"] == "all")
    return {"summary": f"Hawk-Eye first serves: mean T−Wide gap {g0['mean_gap'][0] * 100:.1f} pp in the real data, "
                       f"{g0['mean_gap'][1] * 100:.1f} pp after shuffling who won each point.",
            "meta": {"unit": "server × court side × serve number (as 1.1)",
                     "steps": ["Real serves", "Payoffs shuffled"],
                     "shuffle": f"win flags permuted once within each unit (numpy seed {SEED}, units in file order); p recomputed with 1.1's test "
                                "(Pearson chi-square, permutation when an expected count < 5); gap = |T win rate − Wide win rate|",
                     "reference": "gap_mean_null_1000 = mean gap over 1000 shuffles per unit (1.1, src/ch2_minimax_extras.py)",
                     "hist": f"{P_BINS} equal bins of p on [0, 1], as 1.1 (b); [real, shuffled]",
                     "sources": sources, "generated_by": SCRIPT},
            "facets": {"source": ["he", "mcp"], "serve_no": [1, 2], "subset": ["all", "break_point"], "gender": ["all", "M", "W"]},
            "groups": groups, "units": units_out}


# =====================================================================================================
# 1.1(c) runs examples
# =====================================================================================================

def match_label(mid: str) -> str:
    parts = mid.split("-")
    return f"{parts[0][:4]} {parts[2].replace('_', ' ')} {parts[3]}"


def build_runs(trial: bool) -> dict:
    import ch2_serve_minimax as SM
    sv, _ = SM.mcp_serves(3 if trial else 0)
    runs = json.loads((PROC / "ch2" / "mcp_minimax_runs.json").read_text())
    zfig = {(s["match_id"], s["server"], s["side"]): s for s in runs["sequences"]}
    g = sv.loc[(sv["serve_no"] == 1) & sv["direction"].isin(["T", "Wide"])].sort_values(["match_id", "order"])
    cands = []
    for (mid, server, side), x in g.groupby(["match_id", "server", "side"], sort=False):
        if not (20 <= len(x) <= 30 or (trial and len(x) >= 5)):
            continue
        rz = SM.runs_z(x["direction"].tolist())
        if rz and rz["z"] is not None:
            cands.append((rz["z"], mid, server, side, x))
    log(f"1.1c: {len(cands)} candidate sequences of 20–30 first serves")

    def pick(kind):
        if kind == "many":
            c = [s for s in cands if s[0] >= 1.96]
            return (max(c, key=lambda s: (len(s[4]) == 25, -abs(s[0] - 2.6))) if c else max(cands, key=lambda s: s[0])), bool(c)
        if kind == "normal":
            return min(cands, key=lambda s: (abs(s[0]), abs(len(s[4]) - 25))), True
        c = [s for s in cands if s[0] <= -1.96]
        return (min(c, key=lambda s: (abs(len(s[4]) - 25), s[0])) if c else min(cands, key=lambda s: s[0])), bool(c)

    seqs = []
    for kind, verdict in (("many", "too often"), ("normal", "about right"), ("few", "too rarely")):
        (z, mid, server, side, x), meets = pick(kind)
        dirs, won = x["direction"].tolist(), x["won"].astype(bool).tolist()
        steps = []
        for k in range(1, len(dirs) + 1):
            rz = SM.runs_z(dirs[:k]) if k >= 2 else None
            sw = sum(1 for a, b in zip(dirs[:k], dirs[1:k]) if a != b)
            steps.append({"switches": sw, "expected": r4(rz["expected"], 2) if rz else None, "z": r4(rz["z"], 3) if rz and rz["z"] is not None else None})
        fin = SM.runs_z(dirs)
        ref = zfig.get((mid, server, side))
        seqs.append({"kind": kind, "verdict": verdict, "meets_threshold": meets, "match_id": mid, "match": match_label(mid),
                     "server": x["server_label"].iat[0], "gender": x["gender"].iat[0], "side": side, "n": len(dirs),
                     "dirs": dirs, "won": won, "steps": steps, "z": r4(fin["z"], 3), "switches": fin["switches"],
                     "expected": r4(fin["expected"], 2), "z_in_figure": ref["z"] if ref else None,
                     "caption": f"{x['server_label'].iat[0]} switched {fin['switches']} times; a random server would switch about "
                                f"{fin['expected']:.0f} times: {verdict}." + ("" if meets else " (No sequence of this length crosses −1.96; this is the lowest z.)")})
    grp = next(gq for gq in runs["groups"] if gq["gender"] == "all")
    return {"summary": " ".join(s["caption"] for s in seqs),
            "meta": {"sample": "M", "description": runs["meta"]["description"], "period": runs["meta"]["period"],
                     "selection": "first serves, T and Wide only, one server × match × court side with 20–30 serves (Body serves dropped, as 1.1 c); "
                                  "too often = z ≥ 1.96 (25 serves preferred, then z nearest 2.6); about right = |z| smallest; "
                                  "too rarely = z ≤ −1.96 nearest 25 serves, else the lowest z (flagged by meets_threshold = false)",
                     "running": "steps[k]: switches, expected switches and z for the first k+1 serves, each from that prefix's own T/Wide counts",
                     "all_sequences": grp["sequences"], "share_too_many_switches": grp["share_too_many_switches"],
                     "generated_by": SCRIPT},
            "sequences": seqs}


# =====================================================================================================
# 1.2 win-stay
# =====================================================================================================

def build_winstay(trial: bool) -> dict:
    import ch2_repeat_switch as RS
    from ch4_bp_decomp import resample_counts
    fs, _ = RS.first_serves("mcp", 3 if trial else 0)
    p = RS.make_pairs(fs.loc[fs["direction"].isin(["T", "Wide"])])
    fig = json.loads((PROC / "ch2" / "mcp_repeat_switch.json").read_text())
    rng = np.random.default_rng(SEED)
    rows, inter = [], []
    for g in ("M", "W", "all"):
        pg = p.loc[(p["gender"] == g) | (g == "all")]
        matches = sorted(pg["match_id"].unique())
        C = resample_counts(len(matches), rng)

        def sums(mask):
            x = pg.loc[mask].groupby("match_id")["repeat"].agg(["sum", "size"]).reindex(matches, fill_value=0)
            return x["sum"].to_numpy(float), x["size"].to_numpy(float)
        won, bp = pg["prev_won"].to_numpy(bool), pg["break_point"].to_numpy(bool)
        parts = {(s, w): sums((bp if s == "bp" else ~bp) & (won if w else ~won)) for s in ("bp", "non") for w in (True, False)}
        with np.errstate(divide="ignore", invalid="ignore"):
            def ws(s, Cm):
                (nw, dw), (nl, dl) = parts[(s, True)], parts[(s, False)]
                return (Cm @ nw) / (Cm @ dw) - (Cm @ nl) / (Cm @ dl)
            point = {s: float(ws(s, np.ones((1, len(matches))))[0]) for s in ("bp", "non")}
            reps = ws("bp", C) - ws("non", C)
        reps = reps[np.isfinite(reps)]
        # Too few usable replicates (tiny samples, e.g. the trial run): no interval rather than a misleading one.
        lo, hi = np.percentile(reps, [2.5, 97.5]) if len(reps) >= 0.9 * B else (np.nan, np.nan)
        inter.append({"gender": g, "diff_bp": r4(point["bp"]), "diff_non_bp": r4(point["non"]), "interaction": r4(point["bp"] - point["non"]),
                      "ci": [r4(lo), r4(hi)], "significant": bool(np.isfinite(lo) and (lo > 0 or hi < 0)), "n_matches": len(matches)})
        for sub in ("all", "break_point"):
            grp = next((x for x in fig["groups"] if x["gender"] == g and x["subset"] == sub), None)
            if grp is None:
                continue
            w = grp["win_stay"]
            rows.append({"gender": g, "subset": sub, "after_win": w["p_repeat_after_win"], "after_win_ci": w["ci_after_win"], "n_after_win": w["n_after_win"],
                         "after_loss": w["p_repeat_after_loss"], "after_loss_ci": w["ci_after_loss"], "n_after_loss": w["n_after_loss"],
                         "diff": w["diff"], "diff_ci": w["ci"]})
    iw = next(i for i in inter if i["gender"] == "W")
    wbp = next(r for r in rows if r["gender"] == "W" and r["subset"] == "break_point")
    cap_bp = ("On break points, women lean much harder on the last point's outcome; men barely change." if iw["significant"]
              else "On break points the gap widens for women, though not statistically distinguishable from all points; men barely change.")
    return {"summary": cap_bp,
            "meta": {"sample": "M", "description": fig["meta"]["description"], "period": fig["meta"]["period"], "matches": fig["meta"]["matches"],
                     "pairs": fig["meta"]["pairs"], "steps": ["All points", "Break points"],
                     "win_stay": "P(repeat the previous direction on that court | previous point there won / lost); values and CIs copied from mcp_repeat_switch.json",
                     "interaction": "(win − loss gap on break-point pairs) − (gap on all other pairs), per gender; CI: cluster bootstrap 95% resampling matches "
                                    f"(B = {B}, seed {SEED}); decides the wording of the break-point caption",
                     "captions": ["After a won point, servers repeat their direction slightly more often.", cap_bp],
                     "women_break_point_diff": wbp["diff"], "generated_by": SCRIPT},
            "rows": rows, "interaction": inter}


# =====================================================================================================
# 2.3 diversity
# =====================================================================================================

def build_diversity(trial: bool) -> dict:
    from ch2_diversity_winrate import corr, match_bootstrap, ols_line
    d = pd.read_csv(PROC / "ch2" / "diversity_vs_winrate.csv")
    d = d.dropna(subset=["diversity", "win_share", "resid_div", "resid_win"]).reset_index(drop=True)
    if trial:
        d = d.loc[d["match_id"].isin(d["match_id"].drop_duplicates().head(40))]
    summ = json.loads((PROC / "ch2" / "diversity_vs_winrate_summary.json").read_text())
    stats = []
    for g in ("all", "M", "W"):
        sub = d.loc[(d["gender"] == g) | (g == "all")]
        for view, (xc, yc) in (("raw", ("diversity", "win_share")), ("rank_controlled", ("resid_div", "resid_win"))):
            x, y = sub[xc].to_numpy(float), sub[yc].to_numpy(float)
            r, _ = corr(x, y)
            (lo, hi), _ = match_bootstrap(x, y, sub["match_id"].to_numpy(), np.random.default_rng(SEED))
            fig = next((s for s in summ["stats"] if s["view"] == view and s["gender"] == g and s["surface"] == "all"), {})
            stats.append({"gender": g, "view": view, "n": int(len(sub)), "r": r4(r), "r_ci": [r4(lo), r4(hi)], "line": ols_line(x, y),
                          "fig_r": fig.get("r"), "fig_n": fig.get("n")})
    pts = [{"id": f"{m}|{p}", "label": f"{p} v {o}", "match": ml, "gender": gd, "raw": [round(a, 4), round(b, 4)], "res": [round(c, 4), round(e, 4)]}
           for m, p, o, ml, gd, a, b, c, e in zip(d["match_id"], d["player"], d["opponent"], d["match_label"], d["gender"],
                                                  d["diversity"], d["win_share"], d["resid_div"], d["resid_win"])]
    s_raw = next(s for s in stats if s["gender"] == "all" and s["view"] == "raw")
    s_rc = next(s for s in stats if s["gender"] == "all" and s["view"] == "rank_controlled")
    caps = [f"Raw: more varied players win slightly fewer points (r = {s_raw['r']:.2f}).".replace("-", "−"),
            f"Account for who they were playing, and the link disappears (r = {s_rc['r']:.2f}).".replace("-", "−")]
    return {"summary": " ".join(caps),
            "meta": {"sample": "M", "description": summ["meta"]["description"], "period": summ["meta"]["period"],
                     "points": "player-matches with diversity, points won and both players' ranks (the rank-controlled sample of 2.3), so every dot exists in both steps",
                     "raw": "x = diversity index, y = share of points won", "controlled": summ["meta"]["controls"] + "; x, y = residuals",
                     "r": f"Pearson r on these points, CI {summ['meta']['ci_method'].split(';')[0]}; line = OLS fit",
                     "raw_r_all_player_matches": next(s["r"] for s in summ["stats"] if s["view"] == "raw" and s["gender"] == "all" and s["surface"] == "all"),
                     "captions": caps, "generated_by": SCRIPT},
            "facets": {"gender": ["all", "M", "W"]}, "stats": stats, "points": pts}


# =====================================================================================================
# 3.3 skill and tactics by rank tier
# =====================================================================================================

def build_tiers(trial: bool) -> dict:
    from ch3_profiles import percentile
    from ch1_net_rate import TIERS, tier_of, cluster_bootstrap
    radar = json.loads((PROC / "ch3" / "radar.json").read_text())
    rev = {i["key"]: i["reversed"] for i in radar["indicators"]}
    ref = {g: {k: np.array([p["values"][k]["rate"] for p in radar["players"] if p["gender"] == g]) for k in rev} for g in ("M", "W")}
    skill, maxdev = [], 0.0
    for t in radar["tiers"]:
        g = t["gender"]
        for k in rev:
            v = t["values"][k]
            pc = percentile(v["rate"], ref[g][k], rev[k])
            maxdev = max(maxdev, abs(pc - v["pct"]))
            ends = sorted([percentile(v["ci_low"], ref[g][k], rev[k]), percentile(v["ci_high"], ref[g][k], rev[k])])
            # radar.json stores rounded player rates, so the mapped ends can miss the copied point by ~1 percentile point.
            ends = [min(ends[0], v["pct"]), max(ends[1], v["pct"])]
            skill.append({"gender": g, "tier": t["tier"], "key": k, "pct": v["pct"], "ci": [round(e, 1) for e in ends],
                          "rate": v["rate"], "n_players": t["n_players"], "n": t["n_player_matches"]})
    tactics, ranges = [], []
    if not trial:
        from ch3_skill_tactics import metric_tables
        want = {"net_rate": ("Net points per point played", "share"), "diversity": ("Diversity index", "index"),
                "fh_drive_share": ("Forehand drives, share of shots", "share")}
        rng = np.random.default_rng(SEED)
        for group, key, label, src, frame in metric_tables():
            if key not in want:
                continue
            fr = frame.dropna(subset=["value"]).copy()
            if "tier" not in fr or fr["tier"].isna().all():
                fr["tier"] = fr["rank"].map(tier_of)
            fr = fr.dropna(subset=["tier"])
            clus = fr["player"] if "player" in fr else fr["match_id"]
            for g in ("M", "W"):
                # Each tactic row's axis spans the middle 80% of player-matches, so tier differences are seen
                # against the real spread between players (an autoscaled axis would magnify tiny changes).
                gv = fr.loc[fr["gender"] == g, "value"]
                ranges.append({"gender": g, "key": key, "p10": r4(gv.quantile(0.1)), "p90": r4(gv.quantile(0.9)), "n": int(len(gv))})
                for tname in TIERS:
                    sel = fr.loc[(fr["gender"] == g) & (fr["tier"] == tname)]
                    if sel.empty:
                        continue
                    lo, hi = cluster_bootstrap(sel["value"].to_numpy(float), clus.loc[sel.index].to_numpy(), rng)
                    tactics.append({"gender": g, "tier": tname, "key": key, "label": want[key][0], "unit": want[key][1], "source": src,
                                    "mean": r4(sel["value"].mean()), "ci": [r4(lo), r4(hi)], "n": int(len(sel)),
                                    "masked": len(sel) < MASK_N})
    return {"summary": "Top-10 players: better on every skill, but they serve, attack and vary their shots in the same way.",
            "meta": {"sample": "M", "description": radar["meta"]["description"], "period": radar["meta"]["period"],
                     "tiers": ">100 → Top 10 (slider order)", "tiers_order": list(reversed(TIERS)),
                     "skill": "3.3 (a): each tier's pooled rate placed on the percentile scale of players with ≥ 5 matches (within gender); "
                              "CI = the tier's cluster-bootstrap rate CI (resampling players) mapped through the same percentile scale",
                     "skill_ci_note": "the percentile reference is rebuilt from radar.json's rounded player rates (max deviation from the stored tier pct: see check_max_pct_diff_vs_radar); interval ends are widened to contain the stored pct",
                     "tactics": "mean per player-match: net points per point played (2.2), diversity index (2.3), forehand-drive share of shots (A4); "
                                "CI: cluster bootstrap 95% resampling players (B = 1000, seed 42)",
                     "indicators": radar["indicators"], "check_max_pct_diff_vs_radar": round(maxdev, 3),
                     "captions": ["Players ranked outside the top 100.", "Ranked 51–100.", "Ranked 11–50.",
                                  "Top-10 players: better on every skill, but they serve, attack and vary their shots in the same way."],
                     "generated_by": SCRIPT},
            "skill": skill, "tactics": tactics, "tactic_ranges": ranges}


# =====================================================================================================
# 4.3 optional: return contact by score state
# =====================================================================================================

# Hawk-Eye scores are point counts (0, 1, 2, 3, …), as in ch4_bp_serve_outcomes.score_control: deuce = level at
# 3+, advantage returner = returner one ahead at 3+. Ordered by pressure on the server.
STATES = [("0-0", lambda s, r: (s == 0) & (r == 0)), ("15-15", lambda s, r: (s == 1) & (r == 1)),
          ("30-30", lambda s, r: (s == 2) & (r == 2)), ("Deuce", lambda s, r: (s == r) & (s >= 3)),
          ("30-40", lambda s, r: (s == 2) & (r == 3)), ("Advantage returner", lambda s, r: (s >= 3) & (r == s + 1))]


def build_score_states(trial: bool) -> dict:
    import ch4_bp_returner as BR
    from ch4_bp_decomp import resample_counts, ratio_ci
    f, _ = BR.load(3 if trial else 0)
    f = f.loc[f["contact_depth"].notna() & (f["is_tiebreak"] != 1)].copy()
    ss, rs = pd.to_numeric(f["server_score"], errors="coerce"), pd.to_numeric(f["returner_score"], errors="coerce")
    rng = np.random.default_rng(SEED)
    rows = []
    for name, rule in STATES:
        f["flag"] = rule(ss, rs).fillna(False).astype(bool)
        pu = BR.unit_paired(f, ["match_id", "returner"], "flag", "contact_depth")
        if pu.empty:
            rows.append({"state": name, "n_units": 0})
            continue
        matches = sorted(pu["match_id"].unique())
        C = resample_counts(len(matches), rng)
        s = pu.groupby("match_id").agg(d=("diff", "sum"), n=("diff", "size")).reindex(matches, fill_value=0)
        lo, hi = ratio_ci(C, s["d"].to_numpy(float), s["n"].to_numpy(float))
        rows.append({"state": name, "n_units": int(len(pu)), "n_matches": len(matches), "diff_m": r4(pu["diff"].mean()),
                     "ci": [r4(lo), r4(hi)], "n_points_state": int(f["flag"].sum())})
    ok = all(r["n_units"] >= MASK_N for r in rows)
    return {"summary": "Return contact depth (m behind the baseline), each score state vs the returner's other first-serve returns in the same match.",
            "meta": {"sample": "H", "unit": "returner × match; first serves in with a tracked return contact; tiebreaks excluded",
                     "states": "server score – returner score; ordered by pressure on the server",
                     "diff": "mean over units of (state mean − other points mean) of contact depth, m (+ = further back)",
                     "ci_method": f"cluster bootstrap 95% resampling matches (B = {B}, seed {SEED})",
                     "enabled": ok, "reason": None if ok else f"a state has fewer than {MASK_N} paired units",
                     "generated_by": SCRIPT},
            "states": rows}


# =====================================================================================================

MD = {
    "2.1": """# angle_states.json

Slider states for the 2.1 animation (continuous angle slider). Sample **H** (Hawk-Eye AO + RG singles, 2019–2021).
Generated by `src/anim_states_more.py` with `ch1_wide_angles.shot_features_all` (same shots as Figure 2.1).

- `edges_deg`: 2° bin edges of |angle| up to the 99th percentile; `meta.quintile_edges_deg` = Figure 2.1's quintiles (tick marks).
- `cells[]` per gender (all/M/W) × bin: `n`, `n_tracked`, `masked` (n < 30), `median_from_centre_m`, `median_depth_m`,
  `median_side_m` (median contact point of the opponent's next shot), `mean_from_centre_m` + `_ci`,
  `won_rate`, `opp_error_rate`, `own_error_rate` + `_ci` (cluster bootstrap by match, B = 1000, seed 42).
- `points[]` per gender × bin: `pts` = up to 300 random next contacts, [depth from the net (m), lateral mirrored to
  the side the ball went (m)].
- `meta.captions`: first / last bin captions (numbers and the "land out" clause decided from the data).
""",
    "1.1b": """# minimax_shuffle_states.json

Slider states for the 1.1 (b) animation (real ↔ payoffs shuffled). Samples **H** and **M** (in charted matches).
Generated by `src/anim_states_more.py` from the serve tables of `src/ch2_serve_minimax.py`.

- `units[]`: `id` (as minimax_shrink_states.json), `source`, `label`, `gender`, `serve_no`, `subset`, `n`,
  `p` = [real p (1.1), p after one shuffle of the win flags within the unit], `gap` = [real, shuffled] |T − Wide| win rate.
- `groups[]` per source × serve × subset × gender: `hist` = [real, shuffled] counts in 20 p bins (as 1.1 b),
  `share_p05`, `mean_gap` ([real, shuffled]), `gap_mean_null_1000` (reference: mean over 1000 shuffles), `fig_*` copies for checks.
""",
    "1.1c": """# runs_example_sequences.json

Three real first-serve sequences for the 1.1 (c) explainer. Sample **M** (in charted matches).
Generated by `src/anim_states_more.py` (`mcp_serves`, `runs_z` of `src/ch2_serve_minimax.py`).

- `sequences[]`: `kind` (many / normal / few), `verdict`, `meets_threshold`, `match`, `server`, `side`, `n`,
  `dirs` (T / Wide per serve), `won` (server won the point), `steps[k]` = {switches, expected, z} after serve k+1,
  final `z`, `switches`, `expected`, `z_in_figure` (the value in mcp_minimax_runs.json), `caption`.
- `meta.all_sequences`: number of sequences in 1.1 (c), for the closing line.
""",
    "1.2": """# winstay_states.json

Slider states for the 1.2 (d) animation (all points ↔ break points). Sample **M** (in charted matches).
Generated by `src/anim_states_more.py`.

- `rows[]` (gender M / W / all × subset all / break_point): `after_win`, `after_loss` (P repeat), CIs, n, `diff` + `diff_ci`
  — copied from mcp_repeat_switch.json `win_stay`.
- `interaction[]` per gender: `diff_bp`, `diff_non_bp`, `interaction` = difference, `ci` (cluster bootstrap by match), `significant`.
- `meta.captions`: two step captions; the break-point wording follows `interaction` for women.
""",
    "2.3": """# diversity_states.json

Slider states for the 2.3 (a) animation (raw ↔ controlling for ranks). Sample **M** (in charted matches).
Generated by `src/anim_states_more.py` from diversity_vs_winrate.csv.

- `points[]`: `id` (match|player), `label`, `match`, `gender`, `raw` = [diversity, share of points won], `res` = [residuals].
  Only player-matches with both players' ranks, so every point exists in both steps.
- `stats[]` per gender × view: `n`, `r` + `r_ci` (bootstrap by match), `line` (OLS slope, intercept), `fig_r` (2.3's value; raw uses
  all 1,258 player-matches, see `meta.raw_r_all_player_matches`).
""",
    "3.3": """# skill_tactics_tier_states.json

Slider states for the 3.3 animation (rank tier slider). Sample **M** (in charted matches).
Generated by `src/anim_states_more.py` from radar.json and `ch3_skill_tactics.metric_tables`.

- `skill[]` per gender × tier × indicator: `pct` (3.3 a value), `ci` (percentile scale), `rate`, `n`, `n_players`.
- `tactics[]` per gender × tier × metric (net_rate, diversity, fh_drive_share): `mean`, `ci` (cluster bootstrap by player), `n`, `unit`, `masked`.
- `tactic_ranges[]` per gender × metric: `p10`, `p90` of player-match values (the row's axis range in the animation).
""",
    "4.3s": """# he_returner_score_states.json

Optional score-state mode of the 4.3 animation. Sample **H**. Generated by `src/anim_states_more.py` with `ch4_bp_returner.load`.

- `states[]`: `state` (server – returner score), `n_units`, `diff_m` (mean paired difference in return contact depth, m,
  + = further behind the baseline), `ci`, `n_points_state`.
- `meta.enabled`: false if any state has fewer than 30 paired units (the front end then hides the mode and logs `meta.reason`).
""",
}

BUILD = {"2.1": build_angles, "1.1b": build_shuffle, "1.1c": build_runs, "1.2": build_winstay, "2.3": build_diversity,
         "3.3": build_tiers, "4.3s": build_score_states}


def report(key: str, doc: dict) -> None:
    print(f"--- {key}")
    if key == "2.1":
        c = doc["meta"]["checks"]
        print(f"shots {c['shots']} (figure {c['fig_shots']}); quintile edges {c['edges']} vs figure {c['fig_edges']}; "
              f"max |won rate − figure| over quintiles {c['max_abs_won_diff_vs_fig']}")
        a = [x for x in doc["cells"] if x["gender"] == "all"]
        print(f"bins {len(a)}; distance {a[0]['median_from_centre_m']} → {a[-1]['median_from_centre_m']} m; "
              f"won {a[0]['won_rate']} → {a[-1]['won_rate']}; own error {a[0]['own_error_rate']} → {a[-1]['own_error_rate']}; "
              f"masked bins {sum(x['masked'] for x in doc['cells'])}")
        print("captions:", doc["meta"]["captions"])
    elif key == "1.1b":
        print("sources:", doc["meta"]["sources"])
        for g in doc["groups"]:
            if g["gender"] == "all" and g["subset"] == "all":
                print(f"{g['source']} serve {g['serve_no']}: share p<.05 {g['share_p05']} (fig {g['fig_share_p05']}); "
                      f"mean gap {g['mean_gap']} (fig {g['fig_gap_mean']}, null1000 {g['gap_mean_null_1000']})")
    elif key == "1.1c":
        for s in doc["sequences"]:
            print(f"{s['kind']}: {s['server']} {s['match']} {s['side']} n {s['n']} z {s['z']} (figure {s['z_in_figure']}), meets {s['meets_threshold']}")
    elif key == "1.2":
        for r in doc["rows"]:
            print(f"{r['gender']} {r['subset']}: after win {r['after_win']:.3f}, after loss {r['after_loss']:.3f}, diff {r['diff']:+.4f}")
        for i in doc["interaction"]:
            print(f"interaction {i['gender']}: bp {i['diff_bp']} non {i['diff_non_bp']} → {i['interaction']} {i['ci']} sig {i['significant']}")
        print("captions:", doc["meta"]["captions"])
    elif key == "2.3":
        for s in doc["stats"]:
            print(f"{s['gender']} {s['view']}: n {s['n']} r {s['r']} {s['r_ci']} (figure r {s['fig_r']}, n {s['fig_n']})")
        print("points", len(doc["points"]))
    elif key == "3.3":
        print(f"skill rows {len(doc['skill'])}, max |pct − radar| {doc['meta']['check_max_pct_diff_vs_radar']}; tactics rows {len(doc['tactics'])}")
        for t in doc["tactics"]:
            if t["gender"] == "M":
                print(f"  {t['key']} {t['tier']}: {t['mean']} {t['ci']} n {t['n']}")
    elif key == "4.3s":
        print("enabled", doc["meta"]["enabled"], doc["meta"]["reason"])
        for s in doc["states"]:
            print(" ", s)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--trial", action="store_true")
    ap.add_argument("--only", default=",".join(BUILD))
    a = ap.parse_args()
    print("=== Validation report: src/anim_states_more.py" + (" (TRIAL, 3 matches)" if a.trial else "") + " ===")
    for key in a.only.split(","):
        t0 = time.time()
        doc = BUILD[key](a.trial)
        path = OUT[key] if not a.trial else INTERIM / "trial" / OUT[key].name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
        if not a.trial:
            path.with_suffix(".md").write_text(MD[key])
        report(key, doc)
        print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB, {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
