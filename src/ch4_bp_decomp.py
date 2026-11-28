"""4.2b data: what changes for the server on break points? (sample M)

Nine server-side metrics, each a ratio of sums (num / den) over service points, compared between break
points (BP) and a comparison set at four levels:
  pooled        all BP points vs all other service points
  paired        player-matches with >= MIN_BP_UNIT BP serves: mean over units of (BP value - other value);
                winners / errors uses the pooled ratio over the paired units (per-unit ratios often divide by 0)
  same_games    only service games that contained a BP: their BP points vs their other points
                (controls for BPs piling up in games where the server is already struggling)
  score         30-40 and 40-AD (BP) vs 30-30 and 40-40 (same stage of the game, not a BP); no tiebreaks
BP = 4.1b's point-by-point flag (score_situation). CIs: cluster bootstrap resampling matches (B = 1000,
seed 42), computed by re-weighting per-match sums. Facets: gender (all/M/W) x server's rank tier.
Excluded: unparsed points, points awarded, point penalties, challenge stops (MCP Overview leaves them out too).

Output: Data/processed/ch4/mcp_bp_decomp.json (+ .md)
Run:    python src/ch4_bp_decomp.py          (full)
        python src/ch4_bp_decomp.py --dry 3  (3 case matches, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch4_winner_error import TIERS, attribute, load_matches, player_tiers, score_situation  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch4" / "mcp_bp_decomp.json"

B, SEED, MIN_BP_UNIT = 1000, 42, 5
EXCLUDED_ENDS = {"point_awarded", "point_penalty", "challenge_stop", ""}
METRICS = [  # key, label, unit
    ("first_in", "1st serves in", "share"),
    ("first_won", "1st-serve points won", "share"),
    ("second_won", "2nd-serve points won", "share"),
    ("serve_winners", "Aces + unreturned serves", "share"),
    ("double_faults", "Double faults", "share"),
    ("rally", "Mean rally length", "shots"),
    ("within3", "Points over within 3 shots", "share"),
    ("w_per_u", "Winners ÷ unforced errors", "ratio"),
    ("won", "Points won", "share"),
]
KEYS = [k for k, _, _ in METRICS]
LEVELS = ["pooled", "paired", "same_games", "score"]
GENDERS = ["all", "M", "W"]
SCORE_CONTROL = {"30-30": "comparison", "40-40": "comparison", "30-40": "bp", "40-AD": "bp"}


# ---------- pure helpers (tested) ----------

def metric_parts(end: str, rally_count: float, first_in: bool, server_won: bool) -> dict:
    """(num, den) for every metric on one service point, from the server's side."""
    att = attribute(end, rally_count, server_won)
    svc = end in ("ace", "unreturnable") or (end == "forced" and rally_count == 1 and server_won)
    rc = 0.0 if pd.isna(rally_count) else float(rally_count)
    return {
        "first_in": (int(first_in), 1), "first_won": (int(first_in and server_won), int(first_in)),
        "second_won": (int(not first_in and server_won), int(not first_in)),
        "serve_winners": (int(svc), 1), "double_faults": (int(end == "double_fault"), 1),
        "rally": (rc, 1), "within3": (int(rc <= 3), 1),
        "w_per_u": (att["w_s"], att["u_s"]), "won": (int(server_won), 1),
    }


def score_control_label(pts: str, tiebreak: bool) -> str | None:
    return None if tiebreak else SCORE_CONTROL.get(str(pts))


def resample_counts(n: int, rng: np.random.Generator) -> np.ndarray:
    """B x n matrix: how often each match is drawn in each bootstrap replicate."""
    idx = rng.integers(0, n, size=(B, n))
    return np.stack([np.bincount(r, minlength=n) for r in idx]).astype(float)


def ratio_ci(C: np.ndarray, num: np.ndarray, den: np.ndarray) -> tuple[float | None, float | None]:
    with np.errstate(divide="ignore", invalid="ignore"):
        r = (C @ num) / (C @ den)
    r = r[np.isfinite(r)]
    if len(r) < B * 0.9:
        return None, None
    lo, hi = np.percentile(r, [2.5, 97.5])
    return float(lo), float(hi)


def diff_ci(C, numA, denA, numB, denB):
    with np.errstate(divide="ignore", invalid="ignore"):
        d = (C @ numB) / (C @ denB) - (C @ numA) / (C @ denA)
    d = d[np.isfinite(d)]
    if len(d) < B * 0.9:
        return None, None
    lo, hi = np.percentile(d, [2.5, 97.5])
    return float(lo), float(hi)


# ---------- points ----------

def load_points(m: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    mp = pd.read_parquet(INTERIM / "mcp_points_M.parquet",
                         columns=["match_id", "Pt", "Set1", "Set2", "Gm1", "Gm2", "Pts", "Svr", "PtWinner"])
    pp = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "parse_ok", "end", "rally_count", "second_serve"])
    d = mp.loc[mp["match_id"].isin(set(m["match_id"]))].merge(pp, on=["match_id", "Pt"]).merge(m, on="match_id").reset_index(drop=True)
    s1 = (d["Svr"] == 1).to_numpy()
    final_tb = np.where(d["tournament"].str.contains("Finals"), 7, 10)
    flags = pd.DataFrame([score_situation(int(a if v else b), int(b if v else a), int(g1 if v else g2), int(g2 if v else g1), p, int(bo), int(t))
                          for v, a, b, g1, g2, p, bo, t in zip(s1, d["Set1"], d["Set2"], d["Gm1"], d["Gm2"], d["Pts"], d["best_of_mcp"], final_tb)])
    d["bp"], d["tiebreak"] = flags["break_point"].to_numpy(), flags["tiebreak"].to_numpy()
    d["server"] = np.where(s1, d["player1"], d["player2"])
    d["won"] = (d["PtWinner"] == d["Svr"]).to_numpy()
    d["first_in"] = ~d["second_serve"].astype(bool)
    d["game"] = d["match_id"] + "|" + d[["Set1", "Set2", "Gm1", "Gm2"]].astype(str).agg("-".join, axis=1)
    checks = {"points": int(len(d)), "bp_points_parsed_4_1b": int((d["bp"] & d["parse_ok"]).sum()),
              "overview_reconciliation": reconcile_overview(d)}
    keep = d["parse_ok"].fillna(False).astype(bool) & ~d["end"].isin(EXCLUDED_ENDS)
    checks["excluded_points"] = int((~keep).sum())
    d = d.loc[keep].reset_index(drop=True)
    checks["bp_points_used"] = int(d["bp"].sum())
    parts = [metric_parts(e, r, f, w) for e, r, f, w in zip(d["end"], d["rally_count"], d["first_in"], d["won"])]
    for k in KEYS:
        d[f"{k}_n"] = [p[k][0] for p in parts]
        d[f"{k}_d"] = [p[k][1] for p in parts]
    d["score_ctrl"] = [score_control_label(p, t) for p, t in zip(d["Pts"], d["tiebreak"])]
    return d, checks


def reconcile_overview(d: pd.DataFrame) -> dict:
    """First serves in / first-serve won / second-serve won per player-match vs MCP Overview (set Total)."""
    x = d.loc[~d["end"].isin({"point_awarded", "point_penalty", "challenge_stop"})]
    g = x.assign(fw=x["first_in"] & x["won"], sw=~x["first_in"] & x["won"]).groupby(["match_id", "server"]).agg(
        pts=("won", "size"), fi=("first_in", "sum"), fw=("fw", "sum"), sw=("sw", "sum"))
    g.index.names = ["match_id", "player"]
    ov = pd.concat([pd.read_csv(RAW / f"charting-{s}-stats-Overview.csv") for s in "mw"])
    ov = ov.loc[(ov["set"] == "Total") & ov["match_id"].isin(set(d["match_id"]))].set_index(["match_id", "player"])
    j = ov.join(g, how="inner")
    return {"player_matches": int(len(j)),
            "first_in": round(float((j["first_in"] == j["fi"]).mean()), 4),
            "first_won": round(float((j["first_won"] == j["fw"]).mean()), 4),
            "second_won": round(float((j["second_won"] == j["sw"]).mean()), 4),
            "first_in_and_won": round(float(((j["first_in"] == j["fi"]) & (j["first_won"] == j["fw"])).mean()), 4),
            "first_in_serve_level": round(float(1 - (j["first_in"] - j["fi"]).abs().sum() / j["first_in"].sum()), 5)}


# ---------- levels ----------

def per_match_sums(x: pd.DataFrame, matches: list[str]) -> tuple[np.ndarray, np.ndarray]:
    g = x.groupby("match_id")[[f"{k}_n" for k in KEYS] + [f"{k}_d" for k in KEYS]].sum().reindex(matches, fill_value=0)
    return g[[f"{k}_n" for k in KEYS]].to_numpy(float), g[[f"{k}_d" for k in KEYS]].to_numpy(float)


def split_level(d: pd.DataFrame, level: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(comparison points, BP points) for a level (the paired level is handled separately)."""
    if level == "same_games":
        games = set(d.loc[d["bp"], "game"])
        g = d.loc[d["game"].isin(games)]
        return g.loc[~g["bp"]], g.loc[g["bp"]]
    if level == "score":
        return d.loc[d["score_ctrl"] == "comparison"], d.loc[d["score_ctrl"] == "bp"]
    return d.loc[~d["bp"]], d.loc[d["bp"]]


def pooled_cells(a: pd.DataFrame, b: pd.DataFrame, rng) -> list[dict]:
    matches = sorted(set(a["match_id"]) | set(b["match_id"]))
    if not matches:
        return [None] * len(KEYS)
    nA, dA = per_match_sums(a, matches)
    nB, dB = per_match_sums(b, matches)
    C = resample_counts(len(matches), rng)
    out = []
    for j, k in enumerate(KEYS):
        va = nA[:, j].sum() / dA[:, j].sum() if dA[:, j].sum() else None
        vb = nB[:, j].sum() / dB[:, j].sum() if dB[:, j].sum() else None
        out.append({"metric": k, "comparison": va, "bp": vb, "diff": None if va is None or vb is None else vb - va,
                    "comparison_ci": ratio_ci(C, nA[:, j], dA[:, j]), "bp_ci": ratio_ci(C, nB[:, j], dB[:, j]),
                    "diff_ci": diff_ci(C, nA[:, j], dA[:, j], nB[:, j], dB[:, j]),
                    "n_comparison": int(dA[:, j].sum()) if k != "w_per_u" else int(len(a)),
                    "n_bp": int(dB[:, j].sum()) if k != "w_per_u" else int(len(b)), "n_matches": len(matches)})
    return out


def paired_cells(d: pd.DataFrame, rng) -> list[dict]:
    bpn = d.loc[d["bp"]].groupby(["match_id", "server"]).size()
    units = set(bpn[bpn >= MIN_BP_UNIT].index)
    x = d.loc[[u in units for u in zip(d["match_id"], d["server"])]]
    if x.empty:
        return [None] * len(KEYS)
    cols = [f"{k}_n" for k in KEYS] + [f"{k}_d" for k in KEYS]
    s = x.groupby(["match_id", "server", "bp"])[cols].sum().unstack("bp")
    matches = sorted(set(x["match_id"]))
    C = resample_counts(len(matches), rng)
    pooled = pooled_cells(x.loc[~x["bp"]], x.loc[x["bp"]], rng)
    out = []
    for j, k in enumerate(KEYS):
        if k == "w_per_u":   # per-unit ratios often divide by zero: pooled over the paired units instead
            out.append({**pooled[j], "n_units": len(units), "method": "pooled ratio over paired units"})
            continue
        with np.errstate(divide="ignore", invalid="ignore"):
            va = s[(f"{k}_n", False)] / s[(f"{k}_d", False)]
            vb = s[(f"{k}_n", True)] / s[(f"{k}_d", True)]
        ok = va.notna() & vb.notna() & np.isfinite(va) & np.isfinite(vb)
        u = pd.DataFrame({"a": va[ok], "b": vb[ok]}).reset_index()
        per = u.assign(diff=u["b"] - u["a"], one=1).groupby("match_id")[["a", "b", "diff", "one"]].sum().reindex(matches, fill_value=0)
        n = per["one"].to_numpy(float)
        mean = lambda c: float(per[c].sum() / n.sum()) if n.sum() else None  # noqa: E731
        out.append({"metric": k, "comparison": mean("a"), "bp": mean("b"), "diff": mean("diff"),
                    "comparison_ci": ratio_ci(C, per["a"].to_numpy(float), n), "bp_ci": ratio_ci(C, per["b"].to_numpy(float), n),
                    "diff_ci": ratio_ci(C, per["diff"].to_numpy(float), n),
                    "n_units": int(n.sum()), "n_matches": len(matches), "method": "mean of per-player-match differences"})
    return out


# ---------- main ----------

def rnd(v):
    if isinstance(v, (float, np.floating)):
        return None if not np.isfinite(v) else float(f"{float(v):.5g}")
    if isinstance(v, tuple):
        return [rnd(x) for x in v]
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, dict):
        return {a: rnd(b) for a, b in v.items()}
    if isinstance(v, list):
        return [rnd(x) for x in v]
    return v


MIN_UNITS_HEADLINE = 30


def summary_sentence(cells: list[dict], gender: str = "all", tier: str = "all") -> str:
    """Headline for one subset, built only from that subset's cells (the chart's takeawayFor uses the same rules).

    Leads with the score-controlled result; 'mostly selection' only if the within-player-match gap is under half
    the raw gap. Fewer than 30 paired player-matches -> 'too few player-matches' instead of a number."""
    get = lambda lv: next((c for c in cells if c["level"] == lv and c["metric"] == "won"  # noqa: E731
                           and c["gender"] == gender and c["tier"] == tier), None)
    pp = lambda v: f"{v * 100:+.1f} pp".replace("-", "−")  # noqa: E731
    sc, pa, po = get("score"), get("paired"), get("pooled")
    if not sc or sc["diff"] is None or not po or po["diff"] is None:
        return "Too few break points in this subset."
    few = not pa or pa["diff"] is None or (pa.get("n_units") or 0) < MIN_UNITS_HEADLINE
    head = (f"Controlling for score, servers won {sc['bp']:.0%} of break points, {abs(sc['diff']) * 100:.1f} pp "
            f"{'fewer' if sc['diff'] < 0 else 'more'} than at 30-30/deuce")
    if few:
        return f"{head} (too few player-matches for the within-match comparison); the raw gap is {pp(po['diff'])}."
    if abs(po["diff"]) < 0.005:   # nothing to decompose
        return f"{head} ({pp(pa['diff'])} within the same player-match); the raw gap is small ({pp(po['diff'])})."
    ratio = abs(pa["diff"]) / abs(po["diff"])
    kind = "mostly selection" if ratio < 0.5 else "partly selection" if ratio < 1 else "not explained by selection"
    return (f"{head} ({pp(pa['diff'])} within the same player-match); the raw gap of {pp(po['diff'])} is {kind}: "
            f"comparing each server with themselves in the same match leaves {pp(pa['diff'])}.")


def significant(c: dict | None) -> bool:
    return bool(c and c["diff_ci"][0] is not None and (c["diff_ci"][0] > 0 or c["diff_ci"][1] < 0))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", type=int, default=0)
    ap.add_argument("--summary-only", action="store_true", help="rewrite the summary field of the existing JSON; nothing else")
    args = ap.parse_args()
    if args.summary_only:
        doc = json.loads(OUT.read_text())
        doc["summary"] = summary_sentence(doc["cells"])
        OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
        print("summary:", doc["summary"])
        return 0
    rng = np.random.default_rng(SEED)

    m = load_matches()
    if args.dry:
        m = m.loc[m["match_id"].isin(set(pd.read_csv(SHARED / "case_matches.csv")["match_id"].head(args.dry)))]
    d, checks = load_points(m)
    tiers = player_tiers(m)[["match_id", "player", "tier"]].rename(columns={"player": "server"})
    d = d.merge(tiers, on=["match_id", "server"], how="left")

    cells = []
    for g in GENDERS:
        for t in ["all"] + TIERS:
            f = d.loc[((d["gender"] == g) | (g == "all")) & ((d["tier"] == t) | (t == "all"))]
            for level in LEVELS:
                rows = paired_cells(f, rng) if level == "paired" else pooled_cells(*split_level(f, level), rng)
                for k, c in zip(KEYS, rows):
                    if c is None:
                        c = {"metric": k, "comparison": None, "bp": None, "diff": None, "comparison_ci": (None, None),
                             "bp_ci": (None, None), "diff_ci": (None, None), "n_matches": 0}
                    cells.append({"gender": g, "tier": t, "level": level, **c, "significant": significant(c)})

    get = lambda lv, k, g="all", t="all": next(c for c in cells if c["level"] == lv and c["metric"] == k and c["gender"] == g and c["tier"] == t)  # noqa: E731
    levels_summary = []
    for k, label, unit in METRICS:
        row = {"metric": k, "label": label, "unit": unit}
        signs = []
        for lv in ("pooled", "paired", "same_games", "score"):
            c = get(lv, k)
            row[lv] = {"diff": c["diff"], "diff_ci": c["diff_ci"], "significant": c["significant"]}
            if c["diff"] is not None and lv != "score":   # direction check over the three specified levels
                signs.append(np.sign(c["diff"]))
        row["direction_consistent"] = len(set(signs)) <= 1
        row["significant_at_same_games"] = get("same_games", k)["significant"]
        row["significant_at_score"] = get("score", k)["significant"]
        # Agreement of the three comparisons not biased by the game filter.
        row["robust"] = all(get(lv, k)["significant"] for lv in ("pooled", "paired", "score")) and \
            len({np.sign(get(lv, k)["diff"]) for lv in ("pooled", "paired", "score")}) == 1
        levels_summary.append(row)
    stay = [r["label"] for r in levels_summary if r["significant_at_same_games"]]
    flip = [r["label"] for r in levels_summary if not r["direction_consistent"]]
    pp = lambda c: f"{c['diff'] * 100:+.1f} pp".replace("-", "−") if c["diff"] is not None else "—"  # noqa: E731
    summary = summary_sentence(cells)
    data = rnd({
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(d["match_id"].nunique()), "service_points": int(len(d)),
                 "break_point": "returner at 40 or AD outside tiebreaks (4.1b point-by-point flag)",
                 "levels": {"pooled": "all BP points vs all other service points",
                            "paired": f"player-matches with >= {MIN_BP_UNIT} BP serves; mean of per-unit (BP - other); winners ÷ errors pooled over those units",
                            "same_games": "service games with >= 1 BP: BP points vs the other points of those games",
                            "score": "30-40 and 40-AD (BP) vs 30-30 and 40-40; tiebreaks excluded"},
                 "metrics": {k: {"label": lab, "unit": u} for k, lab, u in METRICS},
                 "definitions": {"serve_winners": "aces + unreturned serves (unreturnable or forced error on the return), as 4.1b",
                                 "w_per_u": "server's winners (incl. aces) ÷ server's unforced errors (double faults excluded), as 4.1b",
                                 "rally": "MCP rally_count: shots incl. the serve, excl. the error shot; double fault = 0",
                                 "first_in": "first serve in = the point did not go to a second serve"},
                 "same_games_caveat": ("a game contains a BP only after the returner has won points in it, so the other points of "
                                       "those games are mostly points the server lost: outcome metrics are biased against them by "
                                       "construction; the score control compares the same stage of the game instead"),
                 "excluded": "unparsed points, points awarded, point penalties, challenge stops",
                 "ci_method": f"cluster bootstrap 95% resampling matches (B = {B}, seed {SEED})",
                 "checks": checks, "generated_by": "src/ch4_bp_decomp.py"},
        "facets": {"gender": GENDERS, "tier": ["all"] + TIERS, "level": LEVELS, "metric": KEYS},
        "levels_summary": levels_summary,
        "cells": cells,
    })

    print("=== 4.2b break-point decomposition verification report ===")
    print(f"checks: {json.dumps(checks)}")
    print(f"service points used {len(d):,}; BP {int(d['bp'].sum()):,}; BP games {d.loc[d['bp'], 'game'].nunique():,}; "
          f"points in BP games {int(d['game'].isin(set(d.loc[d['bp'], 'game'])).sum()):,}; score control "
          f"{d['score_ctrl'].value_counts().to_dict()}")
    bpn = d.loc[d["bp"]].groupby(["match_id", "server"]).size()
    print(f"paired units (>= {MIN_BP_UNIT} BP serves): {int((bpn >= MIN_BP_UNIT).sum())} of {len(bpn)} player-matches with a BP")
    print("all players, differences BP − comparison (95% CI):")
    for k, label, unit in METRICS:
        f = (lambda v: f"{v * 100:+.1f}" if unit == "share" else f"{v:+.2f}")
        line = [f"{label:28s}"]
        for lv in LEVELS:
            c = get(lv, k)
            line.append(f"{lv}: {f(c['diff'])} [{f(c['diff_ci'][0])}, {f(c['diff_ci'][1])}]{'*' if c['significant'] else ' '}"
                        if c["diff"] is not None and c["diff_ci"][0] is not None else f"{lv}: —")
        print("  " + " | ".join(line))
    print(f"direction differs across levels: {flip or 'none'}; significant at same_games: {stay}")
    print("summary:", summary)
    if args.dry:
        print("dry run: nothing written")
        return 0
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
