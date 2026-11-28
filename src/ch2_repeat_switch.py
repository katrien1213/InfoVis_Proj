"""2.1e data: the cost of switching. Does a first serve win more often when it repeats the previous serve
direction than when it switches? (M, re-run on H)

Serves, court side and payoff exactly as 2.1d (loaders reused): first serves incl. faults; payoff = the server
won the point. Pairs: per server x match x side, first serves in time order, T and Wide only (Body dropped, as
the 2.1d runs test); each serve is compared with the previous T/Wide first serve on the same side; the first
of each sequence has no pair. repeat = same direction, switch = different.

  (1) effect   per unit (server x match x side, both kinds present): win(repeat) - win(switch); mean weighted
               by the unit's pairs; cluster bootstrap CI resampling matches. Robustness: logit with server x
               match fixed effects (won ~ repeat + Wide + previous point won + break point + set and game
               difference), fitted here in numpy (fixed effects profiled out), cluster-robust SE by match.
  (2) dose     the same by the unit's own 2.1d runs-test z: < 0, 0-1.96, > 1.96 (switches too much).
  (3) mechanism ace, serve-winner (unreturned first serve), return-error and first-serve fault rates on repeat
               vs switch (pooled; cluster bootstrap CI of the difference).
  (4) win-stay  P(repeat | previous same-side first-serve point won) vs P(repeat | lost).
  null         directions shuffled within each sequence (500 times): where the observed effect falls.

Outputs: Data/processed/ch2/{mcp,he}_repeat_switch.json (+ .md)
Run:     python src/ch2_repeat_switch.py               (both)
         python src/ch2_repeat_switch.py --dry 3       (3 matches per source, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch2_serve_minimax import HE_RAW, MIN_RUN, he_serves, mcp_serves, rnd  # noqa: E402
from ch4_bp_decomp import diff_ci, ratio_ci, resample_counts  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch2"

SEED, N_NULL, Z = 42, 500, 1.96
GENDERS = ["all", "M", "W"]
SUBSETS = ["all", "break_point"]
TIERS = [("z < 0", -np.inf, 0.0), ("0 ≤ z < 1.96", 0.0, Z), ("z ≥ 1.96", Z, np.inf)]
MECH = [("ace", "Aces"), ("serve_winner", "Unreturned first serves"), ("return_error", "Return errors"), ("fault", "First-serve faults")]
COVARS = ["repeat", "wide", "prev_point_won", "break_point", "set_diff", "game_diff"]


# ---------- pure helpers (tested) ----------

def make_pairs(fs: pd.DataFrame) -> pd.DataFrame:
    """fs: first serves with match_id, server, side, order, direction (T/Wide only), won.
    Adds prev_dir / prev_won from the previous serve of the same server x match x side; drops unpaired rows."""
    fs = fs.sort_values(["match_id", "server", "side", "order"])
    g = fs.groupby(["match_id", "server", "side"], sort=False)
    fs = fs.assign(prev_dir=g["direction"].shift(1), prev_won=g["won"].shift(1))
    p = fs.loc[fs["prev_dir"].notna()].copy()
    p["repeat"] = p["direction"] == p["prev_dir"]
    p["prev_won"] = p["prev_won"].astype(bool)
    return p


def unit_table(p: pd.DataFrame) -> pd.DataFrame:
    """Per unit: pairs, repeat / switch counts and wins, and win(repeat) - win(switch) when both exist."""
    u = p.assign(rw=p["repeat"] & p["won"], sw=~p["repeat"] & p["won"]).groupby(["match_id", "server", "side"]).agg(
        n_pairs=("won", "size"), n_rep=("repeat", "sum"), w_rep=("rw", "sum"), w_sw=("sw", "sum"))
    u["n_sw"] = u["n_pairs"] - u["n_rep"]
    with np.errstate(divide="ignore", invalid="ignore"):
        u["diff"] = np.where((u["n_rep"] > 0) & (u["n_sw"] > 0), u["w_rep"] / u["n_rep"] - u["w_sw"] / u["n_sw"], np.nan)
    return u.reset_index()


def weighted_effect(u: pd.DataFrame) -> float | None:
    v = u.dropna(subset=["diff"])
    return float((v["diff"] * v["n_pairs"]).sum() / v["n_pairs"].sum()) if len(v) else None


def z_tier(z: float | None) -> str | None:
    if z is None or not np.isfinite(z):
        return None
    return next(name for name, lo, hi in TIERS if lo <= z < hi)


def fe_logit(y: np.ndarray, X: np.ndarray, groups: np.ndarray, clusters: np.ndarray, iters: int = 50) -> dict:
    """Logit with one intercept per group, profiled out (Newton on the Schur complement).
    Groups whose outcomes are all 0 or all 1 carry no information and are dropped."""
    gid, g = np.unique(groups, return_inverse=True)
    ybar = np.bincount(g, weights=y) / np.bincount(g)
    keep = (ybar[g] > 0) & (ybar[g] < 1)
    y, X, clusters = y[keep], X[keep], clusters[keep]
    _, g = np.unique(groups[keep], return_inverse=True)
    G, k = g.max() + 1, X.shape[1]
    cnt = np.bincount(g)
    a = np.log((np.bincount(g, weights=y) / cnt) / (1 - np.bincount(g, weights=y) / cnt))
    b = np.zeros(k)
    for _ in range(iters):
        eta = a[g] + X @ b
        pr = 1 / (1 + np.exp(-eta))
        w = pr * (1 - pr)
        r = y - pr
        d = np.bincount(g, weights=w, minlength=G)
        ga = np.bincount(g, weights=r, minlength=G)
        h = np.stack([np.bincount(g, weights=w * X[:, j], minlength=G) for j in range(k)], axis=1)   # G x k
        A = (X * w[:, None]).T @ X - (h / d[:, None]).T @ h
        gb = X.T @ r - (h / d[:, None]).T @ ga
        db = np.linalg.solve(A, gb)
        da = (ga - h @ db) / d
        b, a = b + db, a + da
        if np.abs(db).max() < 1e-9:
            break
    eta = a[g] + X @ b
    pr = 1 / (1 + np.exp(-eta))
    w = pr * (1 - pr)
    d = np.bincount(g, weights=w, minlength=G)
    h = np.stack([np.bincount(g, weights=w * X[:, j], minlength=G) for j in range(k)], axis=1)
    A = (X * w[:, None]).T @ X - (h / d[:, None]).T @ h
    xt = X - (h / d[:, None])[g]                       # covariates centred within group (weighted)
    s = (y - pr)[:, None] * xt
    _, c = np.unique(clusters, return_inverse=True)
    S = np.stack([np.bincount(c, weights=s[:, j]) for j in range(k)], axis=1)
    Ainv = np.linalg.inv(A)
    V = Ainv @ (S.T @ S) @ Ainv
    se = np.sqrt(np.diag(V))
    return {"coef": b, "se": se, "n": int(len(y)), "n_groups": int(G), "n_clusters": int(c.max() + 1),
            "dropped_groups": int(len(gid) - G), "a": a, "g": g, "X": X}


# ---------- loading ----------

def he_extras(sv: pd.DataFrame) -> pd.DataFrame:
    """Per H first serve: ace, unreturned, return error, mechanism flag, score difference, previous point won."""
    cols = ["set_num", "game_num", "point_num", "serve_num", "server_id", "player1", "point_winner_id", "is_ace",
            "point_end_type", "rally_length", "is_fault", "p1_cum_games", "p2_cum_games", "p1_cum_sets", "p2_cum_sets"]
    frames = []
    for mid in sv["match_id"].unique():
        p = pd.read_csv(HE_RAW / f"{mid}_pbp.csv", usecols=lambda c: c in cols, dtype={"server_id": str, "point_winner_id": str, "player1": str})
        for c in cols:
            if c not in p:
                p[c] = np.nan
        p = p.dropna(subset=["set_num", "game_num", "point_num"])
        p["order"] = p["set_num"].astype(int) * 1_000_000 + p["game_num"].astype(int) * 1_000 + p["point_num"].astype(int)
        win = p.dropna(subset=["point_winner_id"]).groupby("order")["point_winner_id"].last().sort_index()
        prev = win.shift(1)
        f = p.loc[p["serve_num"] == 1].drop_duplicates("order").copy()
        f["winner"] = f["order"].map(win)
        f["prev_winner"] = f["order"].map(prev)
        f["match_id"] = mid
        frames.append(f)
    f = pd.concat(frames, ignore_index=True)
    srv_won = f["winner"] == f["server_id"]
    is_in = f["is_fault"] == 0
    rl = f["rally_length"]
    one = is_in & srv_won & (rl == 1)
    s1 = f["server_id"] == f["player1"]
    out = pd.DataFrame({
        "match_id": f["match_id"], "order": f["order"],
        "ace": (f["is_ace"] == 1) & is_in, "serve_winner": one,
        "return_error": one & f["point_end_type"].isin(["Forced Error", "Unforced Error"]),
        "mech_ok": ~(is_in & (rl < 0)) & f["winner"].notna(),
        "prev_point_won": np.where(f["prev_winner"].isna(), np.nan, (f["prev_winner"] == f["server_id"]).astype(float)),
        "set_diff": np.where(s1, f["p1_cum_sets"] - f["p2_cum_sets"], f["p2_cum_sets"] - f["p1_cum_sets"]),
        "game_diff": np.where(s1, f["p1_cum_games"] - f["p2_cum_games"], f["p2_cum_games"] - f["p1_cum_games"]),
    })
    return out


def mcp_extras(sv: pd.DataFrame) -> pd.DataFrame:
    mp = pd.read_parquet(INTERIM / "mcp_points_M.parquet", columns=["match_id", "Pt", "Set1", "Set2", "Gm1", "Gm2", "Svr", "PtWinner"])
    pp = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "end", "rally_count"])
    d = mp.loc[mp["match_id"].isin(set(sv["match_id"]))].merge(pp, on=["match_id", "Pt"]).sort_values(["match_id", "Pt"])
    d["prev_winner"] = d.groupby("match_id")["PtWinner"].shift(1)
    won = d["PtWinner"] == d["Svr"]
    one = won & (d["rally_count"] == 1)
    s1 = d["Svr"] == 1
    return pd.DataFrame({
        "match_id": d["match_id"], "order": d["Pt"] * 10 + 1,
        "ace_pt": d["end"] == "ace", "unret_pt": one & d["end"].isin(["ace", "unreturnable", "forced", "unforced"]),
        "reterr_pt": one & d["end"].isin(["forced", "unforced"]), "mech_ok": d["end"].ne(""),
        "prev_point_won": np.where(d["prev_winner"].isna(), np.nan, (d["prev_winner"] == d["Svr"]).astype(float)),
        "set_diff": np.where(s1, d["Set1"] - d["Set2"], d["Set2"] - d["Set1"]),
        "game_diff": np.where(s1, d["Gm1"] - d["Gm2"], d["Gm2"] - d["Gm1"]),
    })


def first_serves(key: str, dry: int) -> tuple[pd.DataFrame, dict]:
    sv, checks = (he_serves if key == "he" else mcp_serves)(dry)
    fs = sv.loc[sv["serve_no"] == 1].copy()
    if key == "he":
        fs = fs.merge(he_extras(fs), on=["match_id", "order"], how="left")
    else:
        ex = mcp_extras(fs)
        fs = fs.merge(ex, on=["match_id", "order"], how="left")
        # A fault cannot be an ace or unreturned: the point-level outcome belongs to the second serve then.
        fs["ace"] = fs["ace_pt"].fillna(False) & ~fs["fault"]
        fs["serve_winner"] = fs["unret_pt"].fillna(False) & ~fs["fault"]
        fs["return_error"] = fs["reterr_pt"].fillna(False) & ~fs["fault"]
    fs["mech_ok"] = fs["mech_ok"].fillna(False).astype(bool)
    fs["wide"] = fs["direction"] == "Wide"
    checks["first_serves"] = int(len(fs))
    checks["first_serves_body"] = int((fs["direction"] == "Body").sum())
    return fs, checks


# ---------- analysis ----------

def match_sums(p: pd.DataFrame, num: pd.Series, den: pd.Series, matches: list[str]) -> tuple[np.ndarray, np.ndarray]:
    g = pd.DataFrame({"m": p["match_id"], "n": num.astype(float), "d": den.astype(float)}).groupby("m")[["n", "d"]].sum().reindex(matches, fill_value=0)
    return g["n"].to_numpy(), g["d"].to_numpy()


def effect_block(u: pd.DataFrame, C: np.ndarray, matches: list[str]) -> dict:
    v = u.dropna(subset=["diff"])
    g = v.assign(wd=v["diff"] * v["n_pairs"]).groupby("match_id")[["wd", "n_pairs"]].sum().reindex(matches, fill_value=0)
    lo, hi = ratio_ci(C, g["wd"].to_numpy(float), g["n_pairs"].to_numpy(float))
    rep = (v["w_rep"].sum() / v["n_rep"].sum()) if len(v) else None
    sw = (v["w_sw"].sum() / v["n_sw"].sum()) if len(v) else None
    return {"diff": weighted_effect(u), "ci": [lo, hi], "n_units": int(len(v)), "n_pairs": int(v["n_pairs"].sum()),
            "n_matches": int(v["match_id"].nunique()), "win_repeat_pooled": rep, "win_switch_pooled": sw}


def analyse(p: pd.DataFrame, u: pd.DataFrame, rng) -> dict:
    matches = sorted(p["match_id"].unique())
    C = resample_counts(len(matches), rng)
    out = {"effect": effect_block(u, C, matches)}
    out["dose"] = []
    for name, _, _ in TIERS + [("no runs z", None, None)]:
        sub = u.loc[u["tier"].isna()] if name == "no runs z" else u.loc[u["tier"] == name]
        out["dose"].append({"tier": name, **effect_block(sub, C, matches)})
    rep, sw = p.loc[p["repeat"]], p.loc[~p["repeat"]]
    mech = []
    for k, label in MECH:
        ok_r, ok_s = rep["mech_ok"] | (k == "fault"), sw["mech_ok"] | (k == "fault")
        nB, dB = match_sums(rep, rep[k] & ok_r, ok_r, matches)
        nA, dA = match_sums(sw, sw[k] & ok_s, ok_s, matches)
        r_, s_ = nB.sum() / dB.sum(), nA.sum() / dA.sum()
        mech.append({"metric": k, "label": label, "repeat": r_, "switch": s_, "diff": r_ - s_, "ci": list(diff_ci(C, nA, dA, nB, dB))})
    out["mechanisms"] = mech
    won_prev, lost_prev = p.loc[p["prev_won"]], p.loc[~p["prev_won"]]
    nB, dB = match_sums(won_prev, won_prev["repeat"], pd.Series(1, index=won_prev.index), matches)
    nA, dA = match_sums(lost_prev, lost_prev["repeat"], pd.Series(1, index=lost_prev.index), matches)
    out["win_stay"] = {"p_repeat_after_win": nB.sum() / dB.sum(), "ci_after_win": list(ratio_ci(C, nB, dB)), "n_after_win": int(dB.sum()),
                       "p_repeat_after_loss": nA.sum() / dA.sum(), "ci_after_loss": list(ratio_ci(C, nA, dA)), "n_after_loss": int(dA.sum()),
                       "diff": nB.sum() / dB.sum() - nA.sum() / dA.sum(), "ci": list(diff_ci(C, nA, dA, nB, dB))}
    return out


def permutation_null(p: pd.DataFrame, rng) -> np.ndarray:
    """Weighted repeat - switch effect with each sequence's directions shuffled (outcomes stay in place)."""
    num, den = np.zeros(N_NULL), np.zeros(N_NULL)
    for _, x in p.groupby(["match_id", "server", "side"], sort=False):
        dirs = np.r_[x["prev_dir"].iat[0] == "T", (x["direction"] == "T").to_numpy()].astype(int)  # whole sequence
        w = x["won"].to_numpy(float)
        perm = rng.permuted(np.tile(dirs, (N_NULL, 1)), axis=1)
        rep = perm[:, 1:] == perm[:, :-1]
        nr = rep.sum(axis=1)
        ns = len(w) - nr
        ok = (nr > 0) & (ns > 0)
        diff = np.where(ok, (rep * w).sum(axis=1) / np.maximum(nr, 1) - ((~rep) * w).sum(axis=1) / np.maximum(ns, 1), 0.0)
        num += diff * len(w) * ok
        den += len(w) * ok
    return num / den


def logit_block(p: pd.DataFrame) -> dict:
    x = p.dropna(subset=["prev_point_won", "set_diff", "game_diff"])
    X = np.column_stack([x["repeat"], x["wide"], x["prev_point_won"], x["break_point"], x["set_diff"], x["game_diff"]]).astype(float)
    r = fe_logit(x["won"].to_numpy(float), X, (x["match_id"] + "|" + x["server"].astype(str)).to_numpy(), x["match_id"].to_numpy())
    eta = r["a"][r["g"]] + r["X"] @ r["coef"]
    X1, X0 = r["X"].copy(), r["X"].copy()
    X1[:, 0], X0[:, 0] = 1, 0
    p1 = 1 / (1 + np.exp(-(eta + (X1 - r["X"]) @ r["coef"])))
    p0 = 1 / (1 + np.exp(-(eta + (X0 - r["X"]) @ r["coef"])))
    b, se = r["coef"][0], r["se"][0]
    return {"covariates": COVARS, "coef": r["coef"].tolist(), "se": r["se"].tolist(),
            "p": [float(2 * stats.norm.sf(abs(c / s))) for c, s in zip(r["coef"], r["se"])],
            "repeat_odds_ratio": float(np.exp(b)), "repeat_or_ci": [float(np.exp(b - 1.96 * se)), float(np.exp(b + 1.96 * se))],
            "repeat_ame": float((p1 - p0).mean()), "repeat_ame_ci": [float((p1 - p0).mean() * (b - 1.96 * se) / b), float((p1 - p0).mean() * (b + 1.96 * se) / b)] if b else [None, None],
            "n": r["n"], "n_groups": r["n_groups"], "dropped_groups_all_same": r["dropped_groups"], "n_clusters": r["n_clusters"],
            "rows_without_score": int(len(p) - len(x)), "fixed_effects": "server × match"}


def summary_sentence(g: dict) -> str:
    """Headline for one group (gender x subset); the chart's takeawayFor follows the same rules.
    All points: the ruled-out effect from the CI and the position against the shuffled null.
    Break points: descriptive."""
    e, ws = g["effect"], g["win_stay"]
    if e["diff"] is None:
        return "Too few pairs for this selection."
    pp = lambda v: f"{v * 100:+.1f}".replace("-", "−")  # noqa: E731
    lo, hi = e["ci"]
    head = f"A repeated first-serve direction won {pp(e['diff'])} pp [{pp(lo)}, {pp(hi)}] compared with a switch"
    stay = (f" Servers repeated {ws['p_repeat_after_win']:.0%} of the time after winning the previous point on that court "
            f"and {ws['p_repeat_after_loss']:.0%} after losing it.")
    if g["subset"] != "all":
        return f"{head} on break points (descriptive, few pairs per unit).{stay}"
    if lo <= 0 <= hi:
        side, bound = ("repeating", hi) if e["diff"] >= 0 else ("switching", -lo)
        body = f": a gain from {side} larger than {abs(bound) * 100:.1f} pp can be ruled out"
    else:
        body = f": repeating {'gained' if e['diff'] > 0 else 'cost'} {abs(e['diff']) * 100:.1f} pp"
    nl = g.get("null")
    if nl:
        inside = nl["q025"] <= e["diff"] <= nl["q975"]
        body += f", and the estimate sits {'inside' if inside else 'outside'} the shuffled-direction null"
    return f"{head}{body}.{stay}"


def run_source(key: str, dry: int) -> dict:
    rng = np.random.default_rng(SEED)
    fs, checks = first_serves(key, dry)
    tw = fs.loc[fs["direction"].isin(["T", "Wide"])]
    p = make_pairs(tw)
    u = unit_table(p)
    # Runs z from 2.1d, by the same unit (server x match x side).
    runs = json.loads((OUT / f"{key}_minimax_runs.json").read_text())
    zmap = {(s["match_id"], str(s["server"]), s["side"]): s["z"] for s in runs["sequences"]}
    u["z"] = [zmap.get((m, str(s), sd)) for m, s, sd in zip(u["match_id"], u["server"], u["side"])]
    u["tier"] = u["z"].map(z_tier)
    p = p.merge(u[["match_id", "server", "side", "tier"]], on=["match_id", "server", "side"], how="left")

    seq_len = tw.groupby(["match_id", "server", "side"]).size()
    pairs_long = int((seq_len[seq_len >= MIN_RUN] - 1).sum())
    # The runs test has no z for a sequence that uses one direction only, so 2.1d leaves those out.
    ndir = tw.groupby(["match_id", "server", "side"])["direction"].nunique()
    single = seq_len[(seq_len >= MIN_RUN) & (ndir == 1)]
    any_dir = fs.sort_values(["match_id", "server", "side", "order"])
    prev_any = any_dir.groupby(["match_id", "server", "side"])["direction"].shift(1)
    strict = int((any_dir["direction"].isin(["T", "Wide"]) & prev_any.isin(["T", "Wide"])).sum())
    checks.update({"tw_first_serves": int(len(tw)), "pairs": int(len(p)), "sequences": int(len(seq_len)),
                   "share_without_previous": round(float(len(seq_len) / max(1, len(tw))), 4),
                   "pairs_in_sequences_ge_10": pairs_long,
                   "runs_input_pairs_2_1d": int(sum(s["n"] - 1 for s in runs["sequences"])),
                   "pairs_in_single_direction_sequences_ge_10": int((single - 1).sum()), "single_direction_sequences_ge_10": int(len(single)),
                   "pairs_if_body_breaks_pair": strict})

    groups = []
    for gen in GENDERS:
        for sub in SUBSETS:
            pg = p.loc[((p["gender"] == gen) | (gen == "all")) & (p["break_point"] | (sub == "all"))]
            if pg.empty:
                continue
            ug = unit_table(pg).merge(u[["match_id", "server", "side", "tier"]], on=["match_id", "server", "side"], how="left")
            row = {"gender": gen, "subset": sub, **analyse(pg, ug, rng)}
            if sub == "all":
                null = permutation_null(pg, rng)
                obs = row["effect"]["diff"]
                row["null"] = {"mean": float(null.mean()), "sd": float(null.std(ddof=1)), "q025": float(np.quantile(null, 0.025)), "q50": float(np.quantile(null, 0.5)),
                               "q975": float(np.quantile(null, 0.975)), "observed_percentile": float((null < obs).mean()),
                               "p_two_sided": float(min(1, 2 * min((null >= obs).mean(), (null <= obs).mean()) + 1 / N_NULL))}
                row["logit"] = logit_block(pg) if not dry else None
            groups.append(row)

    units = [{"match_id": r.match_id, "server": str(r.server), "server_label": lab, "gender": gen, "side": r.side,
              "n_rep": int(r.n_rep), "w_rep": int(r.w_rep), "n_sw": int(r.n_sw), "w_sw": int(r.w_sw),
              "diff": None if pd.isna(r.diff) else float(r.diff), "z": r.z, "tier": r.tier}
             for r, lab, gen in zip(u.itertuples(), *[u.merge(fs.drop_duplicates(["match_id", "server"])[["match_id", "server", "server_label", "gender"]],
                                                                on=["match_id", "server"], how="left")[c] for c in ("server_label", "gender")])]
    g0 = next(g for g in groups if g["gender"] == "all" and g["subset"] == "all")
    e, ws = g0["effect"], g0["win_stay"]
    pp = lambda v: f"{v * 100:+.1f} pp".replace("-", "−")  # noqa: E731
    sample = "H" if key == "he" else "M"
    summary = summary_sentence(rnd(g0))   # rounded as in the JSON, so the chart's takeawayFor gives the same text
    doc = {"summary": summary,
           "meta": {"sample": sample, "description": "Hawk-Eye, Australian Open and Roland Garros singles" if key == "he" else "MCP-charted Grand Slams and Tour Finals",
                    "period": "2019–2021" if key == "he" else "2024–2025", "matches": int(fs["match_id"].nunique()),
                    "unit": "server × match × court side", "pairs": "each T/Wide first serve vs the previous T/Wide first serve on the same court (Body dropped, as the 2.1d runs test)",
                    "payoff": "server won the point (faults included; a fault's outcome is decided on the second serve)",
                    "effect": "win(repeat) − win(switch) per unit, mean weighted by the unit's pairs",
                    "ci_method": "cluster bootstrap 95% resampling matches (B = 1000, seed 42)",
                    "null": f"directions shuffled within each sequence ({N_NULL} times, seed {SEED}); outcomes stay in place",
                    "tiers": "the unit's own runs-test z from 2.1d (sequences with ≥ 10 first serves)",
                    "mechanisms": "rates per first serve (incl. faults): aces; unreturned first serves (server won with rally length 1: ace, serve winner or return error); return errors; faults",
                    "logit": "won ~ repeat + Wide + previous point won + break point + set diff + game diff, server × match fixed effects; cluster-robust SE by match",
                    "checks": checks, "generated_by": "src/ch2_repeat_switch.py"},
           "facets": {"gender": GENDERS, "subset": SUBSETS, "tiers": [t[0] for t in TIERS] + ["no runs z"]},
           "groups": groups, "units": units}

    print(f"\n=== 2.1e repeat vs switch: {key.upper()} ({sample}) ===")
    print(f"checks: {json.dumps(checks)}")
    for g in groups:
        e = g["effect"]
        print(f"  [{g['gender']}/{g['subset']}] effect {pp(e['diff'])} [{pp(e['ci'][0])}, {pp(e['ci'][1])}] units {e['n_units']} pairs {e['n_pairs']}"
              + (f" | null mean {pp(g['null']['mean'])} [{pp(g['null']['q025'])}, {pp(g['null']['q975'])}], obs pct {g['null']['observed_percentile']:.2f}" if "null" in g else ""))
        if g["subset"] == "all":
            print("     dose: " + "; ".join(f"{d['tier']}: {pp(d['diff']) if d['diff'] is not None else '—'} (n {d['n_units']})" for d in g["dose"]))
            print("     mech: " + "; ".join(f"{m['metric']}: {m['repeat']:.3f} vs {m['switch']:.3f} ({pp(m['diff'])})" for m in g["mechanisms"]))
            print(f"     win-stay: repeat after win {g['win_stay']['p_repeat_after_win']:.3f}, after loss {g['win_stay']['p_repeat_after_loss']:.3f}")
            if g.get("logit"):
                lg = g["logit"]
                print(f"     logit: OR(repeat) {lg['repeat_odds_ratio']:.3f} [{lg['repeat_or_ci'][0]:.3f}, {lg['repeat_or_ci'][1]:.3f}], p {lg['p'][0]:.3g}, "
                      f"AME {pp(lg['repeat_ame'])}; n {lg['n']}, groups {lg['n_groups']} (dropped {lg['dropped_groups_all_same']}), rows without score {lg['rows_without_score']}")
    print("summary:", summary)
    return doc


def md_text(key: str, d: dict) -> str:
    m, ck = d["meta"], d["meta"]["checks"]
    return f"""# {key}_repeat_switch.json

Data for **Figure 2.1e — The cost of switching**. Generated by `src/ch2_repeat_switch.py`
(log: `Data/interim/logs/ch2_repeat_switch.log`; tests: `tests/test_ch2_repeat_switch.py`).

## Sample ({m['sample']})
{m['description']}, {m['period']}: {m['matches']} matches. Serves, court side and payoff as in 2.1d (`src/ch2_serve_minimax.py`
loaders reused): {ck['first_serves']:,} first serves with a direction, faults included; {ck['first_serves_body']:,} Body serves dropped;
{ck['tw_first_serves']:,} T/Wide first serves in {ck['sequences']:,} server × match × court sequences → {ck['pairs']:,} pairs
({ck['share_without_previous']:.1%} of serves are the first of their sequence and have no pair).
{'In 36 Hawk-Eye matches the running score is missing: those rows are left out of the regression only. ' if key == 'he' else ''}

**Reconciliation with the 2.1d runs input:** pairs in sequences with ≥ 10 serves = {ck['pairs_in_sequences_ge_10']:,}; the runs test used
{ck['runs_input_pairs_2_1d']:,}. The difference ({ck['pairs_in_sequences_ge_10'] - ck['runs_input_pairs_2_1d']}) is exactly the
{ck['single_direction_sequences_ge_10']} sequences that used one direction only ({ck['pairs_in_single_direction_sequences_ge_10']} pairs): the
runs test has no z for them. If a Body serve in between broke the pair, there would be {ck['pairs_if_body_breaks_pair']:,} pairs.

## Definitions
- Pairs: {m['pairs']}. repeat = same direction; switch = different.
- Payoff: {m['payoff']}.
- Effect: {m['effect']}. CI: {m['ci_method']}.
- Null: {m['null']}. Reported: null mean, 2.5–97.5% range, and the observed value's percentile.
- Dose-response tiers: {m['tiers']}: z < 0, 0 ≤ z < 1.96, z ≥ 1.96 (switches too much); units without a z are listed as "no runs z".
- Mechanisms: {m['mechanisms']}. Pooled rates on repeat vs switch; CI of the difference by the same cluster bootstrap.
- Win-stay: P(repeat) after the previous same-court first-serve point was won vs lost (descriptive).
- Robustness: {m['logit']}. Fitted in numpy (fixed effects profiled out by Newton steps); groups with all wins or all losses
  are dropped. AME = average change in the predicted win probability when repeat goes 0 → 1.

## Fields
- `summary`, `meta` (definitions, `checks`), `facets`, `cross_source` (does MCP agree in sign with Hawk-Eye?).
- `groups[]` (gender all/M/W × subset all/break_point): `effect` (diff, ci, n_units, n_pairs, n_matches, pooled win rates),
  `dose[]` (tier + the same fields), `mechanisms[]` (metric, label, repeat, switch, diff, ci), `win_stay`
  (p_repeat_after_win / _loss with CIs and n, diff, ci); for subset all also `null` (mean, sd, q025, q975, observed_percentile,
  p_two_sided) and `logit` (covariates, coef, se, p, repeat_odds_ratio, repeat_or_ci, repeat_ame, n, n_groups, …).
  Break-point rows are descriptive: few pairs per unit.
- `units[]`: match_id, server, server_label, gender, side, n_rep, w_rep, n_sw, w_sw, diff, z (2.1d runs test), tier.

## Caveats
{'In charted matches only (volunteer-annotated, skewed to popular players and late rounds). ' if key == 'mcp' else 'Hawk-Eye-tracked matches only. '}Repeat and switch are the server's own choices,
so the comparison is observational; the fixed-effects logit holds the server and match constant but not the returner's
anticipation. Licence CC BY-NC-SA 4.0 — Jeff Sackmann / Tennis Abstract; Hawk-Eye via seracio/hawkeye.
"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", choices=["he", "mcp", "both"], default="both")
    ap.add_argument("--dry", type=int, default=0)
    args = ap.parse_args()
    docs = {k: run_source(k, args.dry) for k in (["mcp", "he"] if args.source == "both" else [args.source])}
    if len(docs) == 2:
        e = {k: next(g for g in d["groups"] if g["gender"] == "all" and g["subset"] == "all")["effect"] for k, d in docs.items()}
        same = np.sign(e["mcp"]["diff"]) == np.sign(e["he"]["diff"])
        sig = {k: v["ci"][0] is not None and (v["ci"][0] > 0 or v["ci"][1] < 0) for k, v in e.items()}
        note = (f"MCP {e['mcp']['diff'] * 100:+.1f} pp ({'CI excludes 0' if sig['mcp'] else 'CI includes 0'}) and Hawk-Eye "
                f"{e['he']['diff'] * 100:+.1f} pp ({'CI excludes 0' if sig['he'] else 'CI includes 0'}): "
                + ("same direction." if same else "opposite directions."))
        for d in docs.values():
            d["cross_source"] = {"same_direction": bool(same), "note": note}
        print("\ncross-source:", note)
    if args.dry:
        print("dry run: nothing written")
        return 0
    for k, d in docs.items():
        out = OUT / f"{k}_repeat_switch.json"
        out.write_text(json.dumps(rnd(d), ensure_ascii=False, separators=(",", ":")))
        out.with_suffix(".md").write_text(md_text(k, d))
        print(f"size {out.stat().st_size / 1024:.0f} KB -> {out.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
