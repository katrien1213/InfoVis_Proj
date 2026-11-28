"""2.1d data: do servers mix their serve directions like minimax players? (H, re-run on M)

Game-theory unit = server x court side (deuce/ad) x serve number: each is its own "game". Minimax predicts
(1) the server wins equally often with every direction used, and (2) directions are serially independent.

Serve table (one row per serve with a recorded direction, incl. faulted first serves: the direction is
chosen before the server knows the serve will fault). Payoff = the server won the point (after a fault,
on the second serve). Never inferred from player order:
  H  point_winner_id == server_id, taken from the point's last row (empty on faulted first serves);
     side = court_side (checked against score parity); order = (set_num, game_num, point_num); point_ID is missing on some rows.
  M  PtWinner == Svr; direction from the parsed shot codes (4 wide, 5 body, 6 T); side from score parity
     (Pts is server-first; tiebreak points summed); order = Pt.

(1) Units with >= MIN_N serves and T, Wide >= MIN_TW each: win rates by direction (Wilson CI), T - Wide,
    and a test of equal win rates: Pearson chi-square on the 2 x k table, or a permutation test (B shuffles
    of the win flags, seed 42) when an expected count is < 5. Summary: share p < 0.05, KS test of p-value
    uniformity, Fisher's combined test. Calibration: the win flags shuffled within each unit, p recomputed.
(2) Break points: the same with >= MIN_BP serves; if fewer than MIN_UNITS units qualify, both sides are merged.
(3) Runs: per server x match x side, first serves, T and Wide only, time order, length >= MIN_RUN:
    observed switches vs the Wald-Wolfowitz expectation from the sequence's own counts; z > 0 = switches
    more often than independence, z < 0 = less often.

Outputs: Data/processed/ch2/{he,mcp}_minimax_units.json, {he,mcp}_minimax_runs.json (+ .md)
Run:     python src/ch2_serve_minimax.py               (both sources)
         python src/ch2_serve_minimax.py --dry 3       (3 matches per source, low thresholds, nothing written)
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
from ch1_repeat_placement import wilson  # noqa: E402
from ch4_serve_pressure import display_name  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
HE_RAW = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
MCP_RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch2"

DIRS = ["T", "Body", "Wide"]
MIN_N, MIN_TW, MIN_BP, MIN_UNITS, MIN_RUN = 40, 10, 15, 30, 10
B, SEED, ALPHA = 2000, 42, 0.05
GENDERS = ["all", "M", "W"]
GAME = {"0": 0, "15": 1, "30": 2, "40": 3, "AD": 4}


# ---------- pure helpers (tested) ----------

def side_from_score(pts: str, tiebreak: bool) -> str | None:
    """Deuce court when an even number of points has been played in the game (or tiebreak)."""
    try:
        a, b = str(pts).split("-")
        n = int(a) + int(b) if tiebreak else GAME[a] + GAME[b]
    except (ValueError, KeyError):
        return None
    return "deuce" if n % 2 == 0 else "ad"


def chi2_stat(wins: np.ndarray, n: np.ndarray) -> np.ndarray:
    """Pearson chi-square of a 2 x k (won/lost x direction) table; works on stacked rows of `wins`."""
    wins = np.atleast_2d(wins).astype(float)
    tot_w = wins.sum(axis=1, keepdims=True)
    N = n.sum()
    ew = n * tot_w / N
    el = n * (N - tot_w) / N
    with np.errstate(divide="ignore", invalid="ignore"):
        s = np.where(ew > 0, (wins - ew) ** 2 / ew, 0) + np.where(el > 0, ((n - wins) - el) ** 2 / el, 0)
    return s.sum(axis=1)


def equal_rates_test(d: np.ndarray, w: np.ndarray, rng: np.random.Generator) -> tuple[float, float, str]:
    """(statistic, p, method) for 'win rate is the same for every direction used'. d = direction codes."""
    used = np.unique(d)
    if len(used) < 2 or w.all() or (~w).all():
        return 0.0, 1.0, "degenerate"
    idx = np.searchsorted(used, d)
    n = np.bincount(idx, minlength=len(used)).astype(float)
    wins = np.bincount(idx, weights=w.astype(float), minlength=len(used))
    obs = float(chi2_stat(wins, n)[0])
    p_w = w.mean()
    if (n * min(p_w, 1 - p_w)).min() >= 5:
        return obs, float(stats.chi2.sf(obs, len(used) - 1)), "chi2"
    perm = rng.permuted(np.tile(w, (B, 1)), axis=1)
    pw = np.stack([perm[:, idx == j].sum(axis=1) for j in range(len(used))], axis=1)
    sims = chi2_stat(pw, n)
    # Randomised tie-breaking: with few serves the statistic takes few values, and the usual (1 + #>=)/(1 + B)
    # piles p values on a handful of points; this version is exactly Uniform(0, 1) under the null.
    gt, eq = (sims > obs + 1e-9).sum(), (np.abs(sims - obs) <= 1e-9).sum()
    return obs, float((gt + rng.random() * (eq + 1)) / (1 + B)), "permutation"


def runs_z(seq: list[str]) -> dict | None:
    """Wald-Wolfowitz on a T/Wide sequence: switches, expected switches, z. None if one letter only."""
    n1 = sum(1 for s in seq if s == "T")
    n2 = len(seq) - n1
    n = n1 + n2
    if n1 == 0 or n2 == 0:
        return None
    switches = sum(1 for a, b in zip(seq, seq[1:]) if a != b)
    e_runs = 1 + 2 * n1 * n2 / n
    var = 2 * n1 * n2 * (2 * n1 * n2 - n) / (n ** 2 * (n - 1))
    z = (switches + 1 - e_runs) / np.sqrt(var) if var > 0 else None
    return {"n": n, "n_T": n1, "n_Wide": n2, "switches": switches, "expected": e_runs - 1,
            "z": None if z is None else float(z)}


def rnd(v, k=4):
    if isinstance(v, (float, np.floating)):
        # Significant figures, not decimals: tiny p values (e.g. Fisher 4e-13) must not round to 0.
        return None if np.isnan(v) else float(f"{float(v):.{k}g}")
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, dict):
        return {a: rnd(b, k) for a, b in v.items()}
    if isinstance(v, list):
        return [rnd(b, k) for b in v]
    return v


# ---------- serve tables ----------

HE_COLS = ["set_num", "game_num", "point_num", "serve_num", "server_id", "court_side", "serve_dir", "is_fault", "point_winner_id",
           "is_break_point", "server_score", "returner_score", "is_tiebreak"]


def he_serves(n_matches: int = 0) -> tuple[pd.DataFrame, dict]:
    he = pd.read_csv(SHARED / "matches_he.csv", dtype={"player1_id": str, "player2_id": str})
    if n_matches:
        he = he.head(n_matches)
    frames = []
    for r in he.itertuples():
        p = pd.read_csv(HE_RAW / f"{r.match_id}_pbp.csv", usecols=lambda c: c in HE_COLS,
                        dtype={"server_id": str, "point_winner_id": str})
        # point_ID is missing on some rows of 49 matches; its parts (set, game, point) are separate columns.
        p = p.dropna(subset=["set_num", "game_num", "point_num"])
        p["order"] = p["set_num"].astype(int) * 1_000_000 + p["game_num"].astype(int) * 1_000 + p["point_num"].astype(int)
        p["point_key"] = p["order"]
        winner = p.dropna(subset=["point_winner_id"]).groupby("point_key")["point_winner_id"].last()
        p["winner"] = p["point_key"].map(winner)
        p["server"] = p["server_id"].map({r.player1_id: display_name(r.player1), r.player2_id: display_name(r.player2)})
        p = p.assign(match_id=r.match_id, gender=r.gender, surface=r.surface)
        frames.append(p)
    d = pd.concat(frames, ignore_index=True)
    first = d["serve_num"] == 1
    tb = d["is_tiebreak"] == 1
    n_pts = d["server_score"] + d["returner_score"]
    parity = np.where(n_pts % 2 == 0, "DeuceCourt", "AdCourt")
    checks = {"first_serves": int(first.sum()),
              "first_with_direction": int((first & d["serve_dir"].notna()).sum()),
              "first_in_with_direction": int((first & d["serve_dir"].notna() & (d["is_fault"] == 0)).sum()),
              "side_parity_agreement": round(float((parity[~tb] == d.loc[~tb, "court_side"]).mean()), 4),
              "no_point_winner": int((d["serve_dir"].notna() & d["winner"].isna()).sum())}
    d = d.loc[d["serve_dir"].isin(DIRS) & d["winner"].notna() & d["court_side"].notna()]
    out = pd.DataFrame({
        "match_id": d["match_id"], "server": d["server_id"], "server_label": d["server"], "gender": d["gender"],
        "surface": d["surface"], "side": d["court_side"].map({"DeuceCourt": "deuce", "AdCourt": "ad"}),
        "serve_no": d["serve_num"].astype(int), "direction": d["serve_dir"],
        "fault": d["is_fault"] == 1, "won": d["winner"] == d["server_id"],
        "break_point": d["is_break_point"].astype(str) == "True", "order": d["order"]})
    checks["serves_used"] = int(len(out))
    return out.reset_index(drop=True), checks


def mcp_serves(n_matches: int = 0) -> tuple[pd.DataFrame, dict]:
    m = pd.read_csv(SHARED / "matches_mcp.csv", usecols=["match_id", "gender", "surface", "player1", "player2"])
    if n_matches:
        m = m.loc[m["match_id"].isin(set(pd.read_csv(SHARED / "case_matches.csv")["match_id"].head(n_matches)))]
    s = pd.read_parquet(INTERIM / "shots.parquet",
                        columns=["match_id", "Pt", "shot_idx", "serve_no", "category", "direction", "outcome", "hitter_name"])
    s = s.loc[(s["category"] == "serve") & s["match_id"].isin(set(m["match_id"]))]
    pts = pd.read_parquet(INTERIM / "mcp_points_M.parquet", columns=["match_id", "Pt", "Pts", "Gm1", "Gm2", "Svr", "PtWinner"])
    s = s.merge(pts, on=["match_id", "Pt"]).merge(m, on="match_id")
    tb = (s["Gm1"] == 6) & (s["Gm2"] == 6)
    s["side"] = [side_from_score(p, t) for p, t in zip(s["Pts"], tb)]
    sc = s["Pts"].str.split("-", expand=True)
    s["break_point"] = ~tb & (((sc[1] == "40") & sc[0].isin(["0", "15", "30"])) | (sc[1] == "AD"))
    s["dir"] = s["direction"].map({"T": "T", "body": "Body", "wide": "Wide"})
    checks = {"serves": int(len(s)), "first_serves": int((s["serve_no"] == 1).sum()),
              "first_with_direction": int(((s["serve_no"] == 1) & s["dir"].notna()).sum()),
              "first_in_with_direction": int(((s["serve_no"] == 1) & s["dir"].notna() & (s["outcome"] != "fault")).sum()),
              "side_unknown": int(s["side"].isna().sum())}
    checks["servedirection_reconciliation"] = reconcile_mcp(s)
    s = s.loc[s["dir"].notna() & s["side"].notna()]
    out = pd.DataFrame({
        "match_id": s["match_id"], "server": s["hitter_name"], "server_label": s["hitter_name"], "gender": s["gender"],
        "surface": s["surface"], "side": s["side"], "serve_no": s["serve_no"].astype(int), "direction": s["dir"],
        "fault": s["outcome"].isin(["fault", "double_fault"]), "won": s["PtWinner"] == s["Svr"],
        "break_point": s["break_point"], "order": s["Pt"] * 10 + s["serve_no"]})
    checks["serves_used"] = int(len(out))
    return out.reset_index(drop=True), checks


def reconcile_mcp(s: pd.DataFrame) -> dict:
    """Parsed serves vs MCP ServeDirection by side x direction. Row 1 = first serves that landed in; row 2 = all
    second serves incl. double faults (checked by hand: Sinner, 2025 Tour Finals final, 30 in + 5 double
    faults = 35); Total = rows 1 + 2. Faulted first serves are only in the err_* columns."""
    sd = pd.concat([pd.read_csv(MCP_RAW / f"charting-{g}-stats-ServeDirection.csv") for g in "mw"])
    sd = sd.loc[sd["match_id"].isin(set(s["match_id"]))]
    cols = ["deuce_wide", "deuce_middle", "deuce_t", "ad_wide", "ad_middle", "ad_t"]
    s = s.assign(col=s["side"] + "_" + s["dir"].map({"Wide": "wide", "Body": "middle", "T": "t"}))
    ok = s["dir"].notna() & s["side"].notna()
    row1 = ok & (s["serve_no"] == 1) & (s["outcome"] != "fault")
    row2 = ok & (s["serve_no"] == 2)
    out = {}
    for row, mask in (("1", row1), ("2", row2), ("Total", row1 | row2)):
        c = s.loc[mask].groupby(["match_id", "hitter_name", "col"]).size().unstack(fill_value=0).reindex(columns=cols, fill_value=0)
        c.index.names = ["match_id", "player"]
        t = sd.loc[sd["row"] == row].set_index(["match_id", "player"])[cols]
        j = t.join(c.add_suffix("_p"), how="inner").fillna(0)
        a, b = j[cols].to_numpy(float), j[[k + "_p" for k in cols]].to_numpy(float)
        out[row] = {"player_matches": int(len(j)), "cell_agreement": round(float((a == b).mean()), 4),
                    "serve_agreement": round(float(1 - np.abs(a - b).sum() / max(1, a.sum())), 4),
                    "table_serves": int(a.sum()), "parsed_serves": int(b.sum())}
    return out


# ---------- (1)(2) units ----------

def unit_rows(df: pd.DataFrame, keys: list[str], min_n: int, min_tw: int, rng, rng_cal) -> list[dict]:
    rows = []
    for key, g in df.groupby(keys, sort=False):
        cnt = g["direction"].value_counts().reindex(DIRS, fill_value=0)
        if len(g) < min_n or cnt["T"] < min_tw or cnt["Wide"] < min_tw:
            continue
        d = g["direction"].map({"T": 0, "Body": 1, "Wide": 2}).to_numpy()
        w = g["won"].to_numpy(bool)
        stat, p, method = equal_rates_test(d, w, rng)
        _, p_cal, _ = equal_rates_test(d, rng_cal.permutation(w), rng_cal)   # calibration: payoff shuffled
        dirs = {}
        for name in DIRS:
            k, n = int(g.loc[g["direction"] == name, "won"].sum()), int(cnt[name])
            lo, hi = wilson(k, n) if n else (np.nan, np.nan)
            dirs[name] = {"n": n, "share": n / len(g), "won": k, "win": k / n if n else None, "ci": [lo, hi]}
        rec = dict(zip(keys, key if isinstance(key, tuple) else (key,)))
        rows.append({**rec, "server_label": g["server_label"].iat[0], "gender": g["gender"].iat[0],
                     "n": int(len(g)), "n_matches": int(g["match_id"].nunique()), "fault_share": float(g["fault"].mean()),
                     "dirs": dirs, "diff_T_minus_Wide": dirs["T"]["win"] - dirs["Wide"]["win"],
                     "stat": stat, "p": p, "method": method, "p_cal": p_cal})
    return rows


def summarise(units: list[dict]) -> dict:
    p = np.array([u["p"] for u in units])
    pc = np.array([u["p_cal"] for u in units])
    if len(p) == 0:
        return {"units": 0}
    ks, cks = stats.kstest(p, "uniform"), stats.kstest(pc, "uniform")
    fisher = stats.combine_pvalues(np.clip(p, 1e-300, 1), method="fisher")
    return {"units": int(len(p)), "share_p05": float((p < ALPHA).mean()), "expected_share": ALPHA,
            "ks_stat": float(ks.statistic), "ks_p": float(ks.pvalue),
            "fisher_stat": float(fisher.statistic), "fisher_p": float(fisher.pvalue),
            "permutation_share": float(np.mean([u["method"] == "permutation" for u in units])),
            "cal_share_p05": float((pc < ALPHA).mean()), "cal_ks_stat": float(cks.statistic), "cal_ks_p": float(cks.pvalue),
            "p_quantiles": [float(q) for q in np.quantile(p, np.linspace(0, 1, 21))],
            "cal_quantiles": [float(q) for q in np.quantile(pc, np.linspace(0, 1, 21))]}


def build_units(sv: pd.DataFrame, dry: bool) -> tuple[list[dict], list[dict]]:
    rng, rng_cal = np.random.default_rng(SEED), np.random.default_rng(SEED + 1)
    min_n, min_tw, min_bp = (10, 3, 5) if dry else (MIN_N, MIN_TW, MIN_BP)
    units, summary = [], []
    for subset in ("all", "break_point"):
        base = sv if subset == "all" else sv.loc[sv["break_point"]]
        for serve_no in (1, 2):
            g = base.loc[base["serve_no"] == serve_no]
            keys, merged = ["server", "side"], False
            rows = unit_rows(g, keys, min_n if subset == "all" else min_bp, min_tw if subset == "all" else 1, rng, rng_cal)
            if subset == "break_point" and len(rows) < MIN_UNITS and not dry:
                merged = True   # too few units per court: one unit per server, both courts together
                rows = unit_rows(g.assign(side="both"), keys, min_bp, 1, rng, rng_cal)
            for r in rows:
                r.update(subset=subset, serve_no=serve_no)
            units += rows
            for gen in GENDERS:
                sel = [r for r in rows if gen == "all" or r["gender"] == gen]
                summary.append({"subset": subset, "serve_no": serve_no, "gender": gen, "sides_merged": merged,
                                **summarise(sel)})
    return units, summary


# ---------- (3) runs ----------

def build_runs(sv: pd.DataFrame, dry: bool) -> tuple[list[dict], list[dict]]:
    g = sv.loc[(sv["serve_no"] == 1) & sv["direction"].isin(["T", "Wide"])].sort_values(["match_id", "order"])
    seqs = []
    for (mid, server, side), x in g.groupby(["match_id", "server", "side"], sort=False):
        if len(x) < (5 if dry else MIN_RUN):
            continue
        r = runs_z(x["direction"].tolist())
        if r is None or r["z"] is None:
            continue
        seqs.append({"match_id": mid, "server": server, "server_label": x["server_label"].iat[0], "gender": x["gender"].iat[0],
                     "surface": x["surface"].iat[0], "side": side, **r})
    summary = []
    for gen in GENDERS:
        z = np.array([s["z"] for s in seqs if gen == "all" or s["gender"] == gen])
        if len(z) == 0:
            summary.append({"gender": gen, "sequences": 0})
            continue
        summary.append({"gender": gen, "sequences": int(len(z)), "mean_z": float(z.mean()), "sd_z": float(z.std(ddof=1)) if len(z) > 1 else None,
                        "share_abs_ge_196": float((np.abs(z) >= 1.96).mean()),
                        "share_too_many_switches": float((z >= 1.96).mean()), "share_too_few_switches": float((z <= -1.96).mean()),
                        "share_positive": float((z > 0).mean()), "ttest_mean0_p": float(stats.ttest_1samp(z, 0).pvalue) if len(z) > 2 else None})
    return seqs, summary


# ---------- output ----------

SOURCES = {"he": ("H", "Hawk-Eye, Australian Open and Roland Garros singles", "2019–2021", he_serves),
           "mcp": ("M", "MCP-charted Grand Slams and Tour Finals", "2024–2025", mcp_serves)}


def run_source(key: str, dry: int) -> None:
    sample, desc, period, loader = SOURCES[key]
    sv, checks = loader(dry)
    units, usum = build_units(sv, bool(dry))
    seqs, rsum = build_runs(sv, bool(dry))
    u1 = next(s for s in usum if s["subset"] == "all" and s["serve_no"] == 1 and s["gender"] == "all")
    r0 = next(s for s in rsum if s["gender"] == "all")
    summary = (f"In {'Hawk-Eye' if key == 'he' else 'charted'} matches, {u1.get('share_p05', 0):.0%} of {u1['units']} "
               f"server × court units rejected equal first-serve win rates across directions at p < 0.05 (5% expected "
               f"under minimax; Fisher p = {u1.get('fisher_p', float('nan')):.2g}); in {r0['sequences']} serve sequences "
               f"the mean runs z was {r0.get('mean_z', float('nan')):+.2f} "
               f"({r0.get('share_too_many_switches', 0):.0%} switched too often, {r0.get('share_too_few_switches', 0):.0%} too rarely).")
    meta = {"sample": sample, "description": desc, "period": period, "matches": int(sv["match_id"].nunique()),
            "serves": int(len(sv)), "unit": "server × court side × serve number",
            "payoff": "server won the point (a faulted first serve counts with the point's final outcome)",
            "faults": "included: the direction is chosen before the fault",
            "thresholds": {"units": f">= {MIN_N} serves, T and Wide >= {MIN_TW} each",
                           "break_point": f">= {MIN_BP} serves; sides merged if < {MIN_UNITS} units",
                           "runs": f"first serves, T and Wide only, >= {MIN_RUN} per server × match × side"},
            "test": f"Pearson chi-square on won/lost × direction; permutation (B = {B}, seed {SEED}) if an expected count < 5",
            "calibration": "win flags shuffled within each unit, p recomputed (should be ~ uniform)",
            "checks": checks, "generated_by": "src/ch2_serve_minimax.py"}
    units_doc = rnd({"summary": summary, "meta": meta, "facets": {"gender": GENDERS, "subset": ["all", "break_point"], "serve_no": [1, 2]},
                     "groups": usum, "units": units})
    runs_doc = rnd({"summary": summary, "meta": meta, "facets": {"gender": GENDERS}, "groups": rsum, "sequences": seqs})

    print(f"\n=== 2.1d minimax verification report: {key.upper()} ({sample}) ===")
    print(f"checks: {json.dumps(checks)}")
    print(f"serves used {len(sv):,}; by serve number {sv['serve_no'].value_counts().to_dict()}; faults {sv['fault'].mean():.1%}")
    for s in usum:
        if s["gender"] == "all":
            print(f"  [{s['subset']:11s} serve {s['serve_no']}] units {s['units']}"
                  + (f", p<.05 {s['share_p05']:.1%}, KS p {s['ks_p']:.3g}, Fisher p {s['fisher_p']:.3g}, perm {s['permutation_share']:.0%}"
                     f" | calibration p<.05 {s['cal_share_p05']:.1%}, KS {s['cal_ks_stat']:.3f} (p {s['cal_ks_p']:.3g})"
                     if s["units"] else "") + (" [sides merged]" if s["sides_merged"] else ""))
    for s in rsum:
        print(f"  runs [{s['gender']}] {json.dumps(rnd(s, 3))}")
    print("summary:", summary)
    if dry:
        print("dry run: nothing written")
        return
    for name, doc in ((f"{key}_minimax_units", units_doc), (f"{key}_minimax_runs", runs_doc)):
        p = OUT / f"{name}.json"
        p.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
        p.with_suffix(".md").write_text(md_text(name, doc, key))
        print(f"  size {p.stat().st_size / 1024:.0f} KB -> {p.name}")


def md_text(name: str, doc: dict, key: str) -> str:
    m = doc["meta"]
    runs = name.endswith("runs")
    src = ("Hawk-Eye point-by-point (`Data/raw/hawkeye/play_by_play`): `serve_dir`, `serve_num`, `court_side`, "
           "`point_winner_id` (from the point's last row), order = (`set_num`, `game_num`, `point_num`) — `point_ID` is missing on some rows of 49 matches."
           if key == "he" else
           "MCP parsed shots (`Data/interim/shots.parquet`, serve codes 4 wide / 5 body / 6 T) and points "
           "(`mcp_points_M.parquet`): side from score parity (`Pts`, tiebreak points summed), winner = `PtWinner == Svr`, order = `Pt`.")
    fields = ("- `groups[]`: gender (all/M/W), sequences, mean_z, sd_z, share_abs_ge_196, share_too_many_switches (z ≥ 1.96), "
              "share_too_few_switches (z ≤ −1.96), share_positive, ttest_mean0_p.\n"
              "- `sequences[]`: match_id, server, server_label, gender, surface, side, n, n_T, n_Wide, switches, expected "
              "(Wald–Wolfowitz: E[runs] − 1 = 2·n_T·n_Wide/n), z (> 0 = switches more often than independent choice)."
              if runs else
              "- `groups[]`: subset (all/break_point), serve_no, gender, sides_merged, units, share_p05, ks_stat, ks_p, "
              "fisher_stat, fisher_p, permutation_share, cal_share_p05, cal_ks_stat, cal_ks_p, p_quantiles, cal_quantiles (0, 0.05, … 1).\n"
              "- `units[]`: subset, serve_no, server, side (deuce/ad, or both when merged), server_label, gender, n, n_matches, "
              "fault_share, dirs {T, Body, Wide: n, share, won, win, ci [Wilson 95%]}, diff_T_minus_Wide, stat (χ²), p, "
              "method (chi2/permutation/degenerate), p_cal (calibration).")
    return f"""# {name}.json

Data for **Figure 2.1d — Do servers mix like minimax players?** Generated by `src/ch2_serve_minimax.py`
(log: `Data/interim/logs/ch2_serve_minimax.log`; tests: `tests/test_ch2_minimax.py`).

## Sample ({m['sample']})
{m['description']}, {m['period']}: {m['matches']} matches, {m['serves']:,} serves with a direction (faults included).
Source fields: {src}
Checks: `meta.checks` (first serves, with direction, landed in with direction, side agreement / ServeDirection reconciliation).

## Definitions
- Unit ("one game" in the game-theory sense): {m['unit']}. Thresholds: {m['thresholds']['units']}.
  Break points: {m['thresholds']['break_point']}. Runs: {m['thresholds']['runs']}.
- Payoff: {m['payoff']}. Faulted first serves are {m['faults']}.
- Test of equal win rates across the directions used: {m['test']}.
- Calibration: {m['calibration']}.
- Summary statistics: share of units with p < 0.05 (5% expected), KS test of the p values against Uniform(0, 1),
  Fisher's combined test (−2 Σ ln p ~ χ² with 2k df).

## Fields
- `summary`, `meta`, `facets`.
{fields}

## Caveats
Units pool a server's serves across matches and opponents; returners differ, so equal win rates are a test of the
server's mixing against a mixture of returners. p values from the permutation test are discrete. In
{'Hawk-Eye-tracked' if key == 'he' else 'charted'} matches only. Licence CC BY-NC-SA 4.0 — Jeff Sackmann / Tennis Abstract;
Hawk-Eye via seracio/hawkeye.
"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", choices=["he", "mcp", "both"], default="both")
    ap.add_argument("--dry", type=int, default=0, help="N matches per source, low thresholds, write nothing")
    args = ap.parse_args()
    for key in (["he", "mcp"] if args.source == "both" else [args.source]):
        run_source(key, args.dry)
    return 0


if __name__ == "__main__":
    sys.exit(main())
