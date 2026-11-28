"""4.2c supplement: aces and unreturned first serves on break points (sample H), next to 4.2b (MCP).

Definitions as 4.2c: first serves incl. faults; break point = Hawk-Eye `is_break_point`; per-player pairing.
Hawk-Eye `rally_length` excludes the error shot (as MCP), so an unreturned first serve is a point the server won
with rally length 1: an ace (`is_ace`), a serve winner, or a return error (forced or unforced). Length 2 with the
server winning is not an unreturned serve (the return landed). Lengths 0 and -1 on first serves in cannot be
classified and are counted as unidentifiable (left out of the outcome rates, not of points won).

  (1) paired      players with >= MIN_BP break-point first serves: rate on regular (non-BP) vs BP per player, mean of
                  the differences, bootstrap 95% CI resampling players (B = 1000, seed 42)
  (2) score       the same within player: 30-40 and returner advantage vs 30-30 and deuce (no tiebreaks); players need
                  >= MIN_BP serves on each side
  (3) MCP         4.2b's serve_winners and won (pooled / within player-match / score), copied with source labels
Summary applies the interpretation rule in tablecontent.md using 4.2c's first-serve-in and speed results.

Output: Data/processed/ch4/he_bp_serve_outcomes.json (+ .md)
Run:    python src/ch4_bp_serve_outcomes.py          (full)
        python src/ch4_bp_serve_outcomes.py --dry 3  (3 matches, threshold 2, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch4_serve_pressure import display_name  # noqa: E402
from ch4_serve_speed import boot_mean, rnd  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
SHARED = ROOT / "Data" / "processed" / "shared"
CH4 = ROOT / "Data" / "processed" / "ch4"
OUT = CH4 / "he_bp_serve_outcomes.json"

MIN_BP, SEED = 10, 42
GENDERS = ["all", "M", "W"]
METRICS = [("ace", "Aces"), ("unret_nonace", "Unreturned, not an ace"), ("unret", "All unreturned (aces + unreturned)"), ("won", "Points won")]
COLS = ["set_num", "game_num", "point_num", "serve_num", "server_id", "point_winner_id", "is_ace", "point_end_type",
        "rally_length", "is_fault", "is_doublefault", "is_break_point", "server_score", "returner_score", "is_tiebreak", "serve_dir"]


# ---------- pure helpers (tested) ----------

def classify(is_fault: int, is_ace: int, rally_length: float, end: str, server_won: bool) -> dict:
    """Outcome of one first serve. Faults: no ace, not unreturned (the point is decided on the second serve)."""
    if is_fault == 1:
        return {"ok": True, "ace": 0, "unret": 0}
    if pd.isna(rally_length) or rally_length < 1:
        return {"ok": False, "ace": 0, "unret": 0}
    ace = int(is_ace == 1)
    unret = int(ace or (server_won and rally_length == 1 and end in ("Winner", "Forced Error", "Unforced Error")))
    return {"ok": True, "ace": ace, "unret": unret}


def score_control(s: float, r: float, tiebreak: bool) -> str | None:
    """'bp' for 30-40 and returner advantage, 'comparison' for 30-30 and deuce; None otherwise."""
    if tiebreak or pd.isna(s) or pd.isna(r):
        return None
    if (s, r) == (2, 2) or (s == r and s >= 3):
        return "comparison"
    if (s, r) == (2, 3) or (s >= 3 and r == s + 1):
        return "bp"
    return None


def paired_rates(df: pd.DataFrame, flag: str, metric: str, min_n: int) -> pd.DataFrame:
    """Per server: mean of `metric` where flag is False (a) and True (b), both sides with >= min_n serves."""
    g = df.groupby(["server", flag])[metric].agg(["mean", "size"]).unstack(flag)
    g.columns = [f"{a}_{'b' if b else 'a'}" for a, b in g.columns]
    g = g.dropna()
    g = g.loc[(g["size_b"] >= min_n) & (g["size_a"] >= (min_n if flag == "score_bp" else 1))]
    return g.assign(diff=g["mean_b"] - g["mean_a"]).reset_index()


# ---------- loading ----------

def load(dry: int) -> tuple[pd.DataFrame, dict]:
    he = pd.read_csv(SHARED / "matches_he.csv", dtype={"player1_id": str, "player2_id": str})
    if dry:
        he = he.head(dry)
    frames = []
    for r in he.itertuples():
        p = pd.read_csv(RAW / f"{r.match_id}_pbp.csv", usecols=lambda c: c in COLS, dtype={"server_id": str, "point_winner_id": str})
        for c in COLS:
            if c not in p:
                p[c] = np.nan
        p = p.dropna(subset=["set_num", "game_num", "point_num"])
        p["pk"] = p["set_num"].astype(int) * 1_000_000 + p["game_num"].astype(int) * 1_000 + p["point_num"].astype(int)
        win = p.dropna(subset=["point_winner_id"]).groupby("pk")["point_winner_id"].last()
        p["winner"] = p["pk"].map(win)
        p["match_id"], p["gender"] = r.match_id, r.gender
        p["label"] = p["server_id"].map({r.player1_id: display_name(r.player1), r.player2_id: display_name(r.player2)})
        frames.append(p)
    d = pd.concat(frames, ignore_index=True)
    f = d.loc[d["serve_num"] == 1].copy()
    f["won"] = (f["winner"] == f["server_id"]).astype(float)
    f.loc[f["winner"].isna(), "won"] = np.nan
    cl = pd.DataFrame([classify(a, b, c, e, w == 1) for a, b, c, e, w in zip(f["is_fault"], f["is_ace"], f["rally_length"], f["point_end_type"], f["won"])],
                      index=f.index)
    f = f.join(cl)
    f["bp"] = f["is_break_point"].astype(str) == "True"
    f["score_ctrl"] = [score_control(s, r, t == 1) for s, r, t in zip(f["server_score"], f["returner_score"], f["is_tiebreak"])]
    inn = f["is_fault"] == 0
    rl_table = (f.loc[inn].assign(rl=f["rally_length"].clip(-1, 3), sw=f["won"] == 1).groupby(["rl", "sw"]).size().rename("n").reset_index())
    checks = {
        "first_serves": int(len(f)), "bp_first_serves": int(f["bp"].sum()),
        "bp_first_in": int((f["bp"] & inn).sum()),
        "bp_first_in_with_direction_4_2c": int((f["bp"] & inn & f["serve_dir"].notna()).sum()),
        "unidentifiable_first_in": int((inn & ~f["ok"]).sum()), "unidentifiable_share_first_in": round(float((inn & ~f["ok"]).mean() / max(1e-9, inn.mean())), 5),
        "no_point_winner": int(f["won"].isna().sum()),
        "server_won_length_2_first_in": int((inn & (f["rally_length"] == 2) & (f["won"] == 1)).sum()),
        "double_faults": int((d["is_doublefault"] == 1).sum()),
        "rally_length_table_first_in": rl_table.to_dict("records"),
        "score_control_counts": f["score_ctrl"].value_counts().to_dict(),
    }
    f = f.assign(server=f["server_id"], unret_nonace=f["unret"] - f["ace"])
    return f, checks


# ---------- analysis ----------

def paired_block(f: pd.DataFrame, flag: str, rng, min_n: int) -> tuple[list[dict], list[dict]]:
    rows, players = [], []
    meta = f.drop_duplicates("server").set_index("server")[["label", "gender"]]
    for k, _ in METRICS:
        x = f.loc[f["won"].notna()] if k == "won" else f.loc[f["ok"]]
        pr = paired_rates(x, flag, k, min_n).join(meta, on="server")
        for r in pr.itertuples():
            players.append({"server": r.server, "label": r.label, "gender": r.gender, "metric": k, "n_a": int(r.size_a), "n_b": int(r.size_b),
                            "rate_a": float(r.mean_a), "rate_b": float(r.mean_b), "diff": float(r.diff)})
        for g in GENDERS:
            v = pr.loc[(pr["gender"] == g) | (g == "all"), "diff"].to_numpy(float)
            lo, hi = boot_mean(v, rng)
            rows.append({"metric": k, "gender": g, "n_players": int(len(v)), "mean_diff": float(v.mean()) if len(v) else None, "ci": [lo, hi],
                         "pooled_a": float(x.loc[~x[flag].astype(bool) & ((x["gender"] == g) | (g == "all")), k].mean()),
                         "pooled_b": float(x.loc[x[flag].astype(bool) & ((x["gender"] == g) | (g == "all")), k].mean())})
    return rows, players


def mcp_side(gender: str) -> dict:
    p = CH4 / "mcp_bp_decomp.json"
    if not p.exists():
        return {}
    cells = json.loads(p.read_text())["cells"]
    out = {}
    for hk, mk in (("unret", "serve_winners"), ("won", "won")):
        out[hk] = {lv: next(({"diff": c["diff"], "ci": c["diff_ci"]} for c in cells if c["metric"] == mk and c["level"] == lv
                             and c["gender"] == gender and c["tier"] == "all"), None) for lv in ("pooled", "paired", "score")}
    out["ace"] = None            # 4.2b has no ace-only metric
    out["unret_nonace"] = None
    return out


def interpret(paired: list[dict]) -> dict:
    """The rule in tablecontent.md, read from this file and 4.2c's results (all players)."""
    u = next(r for r in paired if r["metric"] == "unret" and r["gender"] == "all")
    a = next(r for r in paired if r["metric"] == "ace" and r["gender"] == "all")
    drop = u["ci"][1] is not None and u["ci"][1] < 0
    ace_drop = a["ci"][1] is not None and a["ci"][1] < 0
    sp = json.loads((CH4 / "he_serve_speed_pressure.json").read_text())
    fi = next(x for x in sp["first_in"] if x["gender"] == "all")
    s1 = next(x for x in sp["paired"] if x["serve_no"] == 1 and x["set"] == "all" and x["gender"] == "all")
    fi_not_lower = fi["he_ci"][1] >= 0
    speed_not_lower = s1["ci"][1] >= 0
    if drop and fi_not_lower and speed_not_lower:
        verdict = ("Aces and unreturned first serves fall on break points while first serves in and serve speed do not: "
                   "the returner returns better (or another side of the serve, such as placement precision, changes).")
    elif not drop:
        verdict = ("Aces and unreturned first serves do not fall on break points in Hawk-Eye: the drop in 4.2b (MCP) may come "
                   "from the sample (2024–25 charted matches) or from the definitions.")
    else:
        verdict = "Unreturned first serves fall on break points, but first serves in or speed fall too, so the rule does not separate the causes."
    return {"unret_drop": drop, "ace_drop": ace_drop, "first_in_not_lower": fi_not_lower, "speed_not_lower": speed_not_lower,
            "first_in_he": {"diff": fi["he_paired_diff"], "ci": fi["he_ci"]}, "speed_first_he": {"diff": s1["mean_diff"], "ci": s1["ci"]},
            "verdict": verdict}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", type=int, default=0)
    args = ap.parse_args()
    min_n = 2 if args.dry else MIN_BP
    rng = np.random.default_rng(SEED)
    f, checks = load(args.dry)
    paired, players = paired_block(f, "bp", rng, min_n)
    sc = f.loc[f["score_ctrl"].notna()].assign(score_bp=lambda t: t["score_ctrl"] == "bp")
    score, _ = paired_block(sc, "score_bp", rng, min_n)
    reg = f.loc[~f["bp"] & f["ok"]]
    ace_reg = {g: float(reg.loc[reg["gender"] == g, "ace"].mean()) for g in "MW"}
    checks["regular_ace_rate_per_first_serve"] = ace_reg
    checks["ace_rate_in_expected_range"] = {"M": 0.05 <= ace_reg["M"] <= 0.15, "W": 0.02 <= ace_reg["W"] <= 0.08}
    rule = interpret(paired) if not args.dry else {"verdict": "dry run"}
    pp = lambda v: "—" if v is None else f"{v * 100:+.1f} pp".replace("-", "−")  # noqa: E731
    g = {r["metric"]: r for r in paired if r["gender"] == "all"}
    s = {r["metric"]: r for r in score if r["gender"] == "all"}
    summary = (f"In Hawk-Eye matches, per player, break points changed the ace rate by {pp(g['ace']['mean_diff'])} "
               f"[{pp(g['ace']['ci'][0])}, {pp(g['ace']['ci'][1])}] and all unreturned first serves by {pp(g['unret']['mean_diff'])} "
               f"[{pp(g['unret']['ci'][0])}, {pp(g['unret']['ci'][1])}] ({g['unret']['n_players']} players); at 30-40 / advantage-out against "
               f"30-30 / deuce the change in unreturned serves was {pp(s['unret']['mean_diff'])} [{pp(s['unret']['ci'][0])}, {pp(s['unret']['ci'][1])}]. "
               + rule["verdict"])
    data = rnd({
        "summary": summary,
        "meta": {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros singles", "period": "2019–2021",
                 "matches": int(f["match_id"].nunique()), "unit": "first serve (faults included), as 4.2c",
                 "definitions": {"ace": "is_ace on a first serve that landed in",
                                 "unret": "server won with rally_length 1: ace, serve winner, or return error (forced or unforced); rally_length excludes the error shot",
                                 "unret_nonace": "unreturned but not an ace", "won": "server won the point (from the point's last row)",
                                 "unidentifiable": "first serves in with rally_length 0 or -1: left out of the outcome rates",
                                 "regular": "every first serve not on a break point", "score_control": "30-40 and returner advantage vs 30-30 and deuce, no tiebreaks"},
                 "mcp_differences": ["MCP rates are per service point (H: per first serve, faults counted as neither ace nor unreturned)",
                                     "MCP serve_winners counts forced return errors only (H: forced and unforced)",
                                     "MCP counts aces on second serves too (H: first serves only)",
                                     "different samples: MCP 2024–25 charted Slams and Tour Finals; H 2019–21 Australian Open and Roland Garros",
                                     "4.2b has no ace-only metric"],
                 "player_threshold": f">= {min_n} break-point first serves (score control: >= {min_n} on each side)",
                 "ci_method": "bootstrap 95% resampling players (B = 1000, seed 42)", "interpretation": rule,
                 "checks": checks, "generated_by": "src/ch4_bp_serve_outcomes.py"},
        "metrics": [{"key": k, "label": lab} for k, lab in METRICS],
        "facets": {"gender": GENDERS},
        "paired": paired, "score": score,
        "mcp": {gen: mcp_side(gen) for gen in GENDERS},
        "players": players,
    })

    print("=== 4.2c supplement: serve outcomes on break points ===")
    print(json.dumps(rnd(checks), ensure_ascii=False)[:1500])
    for r in paired + score:
        if r["gender"] == "all":
            tag = "paired" if r in paired else "score"
            print(f"  [{tag}] {r['metric']:13s} players {r['n_players']}: {pp(r['mean_diff'])} [{pp(r['ci'][0])}, {pp(r['ci'][1])}]; pooled {r['pooled_a']:.3f} → {r['pooled_b']:.3f}")
    print("rule:", json.dumps(rnd(rule), ensure_ascii=False))
    print("summary:", summary)
    if args.dry:
        print("dry run: nothing written")
        return 0
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
