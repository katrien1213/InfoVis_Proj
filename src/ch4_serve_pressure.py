"""4.1a data: do players change where they serve on break points? (sample H, Hawk-Eye)

Score fields (checked): server_score / returner_score = points won in the current game (or
tiebreak) before the point; p*_cum_games / p*_cum_sets = games / sets before the point
(missing in 36 matches). Contexts (flags, not exclusive):
  break point  provided is_break_point (checked against the score)
  tiebreak     provided is_tiebreak
  set point    winning the point would win the game (or tiebreak) for either player, and that
               game would win the set (>= 6 games with a 2-game lead, or the tiebreak)
  match point  a set point that would also win the match (3 sets men, 2 women)
  regular      none of the above (only where the scores allow the check)
Tiebreaks go to 7, except the Australian Open final set (10-point tiebreak at 6–6, 2020–21);
Roland Garros final sets had no tiebreak.
Placement uses first serves that landed in, with a recorded direction or bounce.

Outputs: Data/processed/ch4/he_serve_slope.json, he_serve_bounce_grid.json (+ .md)
Run:     python src/ch4_serve_pressure.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402
from names import normalize_name  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch4"

DIRS = ["T", "Body", "Wide"]
CONTEXTS = ["regular", "break_point", "set_point", "match_point", "tiebreak"]
COLS = ["point_ID", "set_num", "serve_num", "server_id", "player1", "point_winner_id", "is_break_point", "is_tiebreak",
        "server_score", "returner_score", "p1_cum_games", "p2_cum_games", "p1_cum_sets", "p2_cum_sets", "serve_dir",
        "is_fault", "x_serve_bounce", "y_serve_bounce", "x_ball_serve_impact", "court_side"]
MIN_BP, MASK_N = 10, 30
GRID = {"x0": 0.0, "x1": 7.4, "y0": -0.6, "y1": 4.6, "nx": 37, "ny": 26, "bandwidth_m": 0.25}


def wins_game(own: np.ndarray, other: np.ndarray, tb: np.ndarray, target: np.ndarray) -> np.ndarray:
    """Would winning this point win the game (or tiebreak) for the player with `own` points?"""
    need = np.where(tb, target, 4)
    return (own + 1 >= need) & (own + 1 - other >= 2)


def wins_set(game_won: np.ndarray, own_games: np.ndarray, other_games: np.ndarray, tb: np.ndarray) -> np.ndarray:
    """A won tiebreak always wins the set; otherwise >= 6 games with a 2-game lead."""
    return game_won & (tb | ((own_games + 1 >= 6) & (own_games + 1 - other_games >= 2)))


def label_contexts(p: pd.DataFrame, best_of: int, ao: bool) -> pd.DataFrame:
    """Add set_point / match_point / regular flags (NaN-safe: unknown where scores are missing)."""
    srv_p1 = p["server_id"] == p["player1"]
    gs = np.where(srv_p1, p["p1_cum_games"], p["p2_cum_games"]).astype(float)
    gr = np.where(srv_p1, p["p2_cum_games"], p["p1_cum_games"]).astype(float)
    ss = np.where(srv_p1, p["p1_cum_sets"], p["p2_cum_sets"]).astype(float)
    sr = np.where(srv_p1, p["p2_cum_sets"], p["p1_cum_sets"]).astype(float)
    a, b = p["server_score"].to_numpy(float), p["returner_score"].to_numpy(float)
    tb = p["is_tiebreak"].to_numpy() == 1
    final_set = p["set_num"].to_numpy() == best_of
    target = np.where(tb & final_set & ao, 10, 7)
    s_game, r_game = wins_game(a, b, tb, target), wins_game(b, a, tb, target)
    s_set, r_set = wins_set(s_game, gs, gr, tb), wins_set(r_game, gr, gs, tb)
    to_win = (best_of + 1) // 2
    known = ~np.isnan(gs) & ~np.isnan(ss)
    out = p.copy()
    out["score_known"] = known
    out["bp_from_score"] = r_game & ~tb
    out["set_point"] = np.where(known, s_set | r_set, np.nan)
    out["match_point"] = np.where(known, (s_set & (ss + 1 >= to_win)) | (r_set & (sr + 1 >= to_win)), np.nan)
    pressure = out["break_point"] | out["tiebreak"] | (out["set_point"] == 1) | (out["match_point"] == 1)
    out["regular"] = np.where(known, ~pressure, np.nan)
    return out


def display_name(name: str) -> str:
    """'D.THIEM' -> 'D. Thiem'; mixed-case names are kept."""
    n = str(name).replace(".", ". ").replace("  ", " ").strip()
    return n if any(c.islower() for c in n) else " ".join(w.capitalize() if len(w) > 2 else w for w in n.split())


def load_first_serves() -> tuple[pd.DataFrame, dict]:
    he = pd.read_csv(SHARED / "matches_he.csv", dtype={"player1_id": str, "player2_id": str})
    frames, checks = [], {"bp_rows_all_serves": 0, "bp_points": 0, "matches_without_scores": 0}
    for r in he.itertuples():
        p = pd.read_csv(RAW / f"{r.match_id}_pbp.csv", usecols=lambda c: c in COLS,
                        dtype={"server_id": str, "player1": str, "point_winner_id": str, "point_ID": str})
        for c in COLS:
            if c not in p:
                p[c] = np.nan
        p["break_point"] = p["is_break_point"].astype(str) == "True"
        p["tiebreak"] = p["is_tiebreak"] == 1
        checks["bp_rows_all_serves"] += int(p["break_point"].sum())
        p["point_key"] = p["point_ID"].str.rsplit("_", n=1).str[0]
        checks["bp_points"] += int(p.loc[p["break_point"], "point_key"].nunique())
        first = p.loc[p["serve_num"] == 1].copy()
        best_of = 5 if r.league == "atp" else 3
        first = label_contexts(first, best_of, r.tournament == "australian_open")
        checks["matches_without_scores"] += int(not first["score_known"].any())
        ids = {r.player1_id: r.player1, r.player2_id: r.player2}
        first["server_name"] = first["server_id"].map(ids)
        first["match_id"], first["gender"] = r.match_id, ("M" if r.league == "atp" else "W")
        frames.append(first)
    return pd.concat(frames, ignore_index=True), checks


def normalise_bounce(f: pd.DataFrame) -> pd.DataFrame:
    """Server at x < 0 hitting toward +x (180° rotation as in S3); ad-court serves mirrored onto the deuce box."""
    side = np.sign(f["x_ball_serve_impact"]).where(f["x_ball_serve_impact"].notna(), -np.sign(f["x_serve_bounce"]))
    flip = side > 0
    x = np.where(flip, -f["x_serve_bounce"], f["x_serve_bounce"])
    y = np.where(flip, -f["y_serve_bounce"], f["y_serve_bounce"])
    f = f.assign(bx=x, by_raw=y)
    f["by"] = np.where(f["court_side"] == "AdCourt", -f["by_raw"], f["by_raw"])
    return f


def density(x: np.ndarray, y: np.ndarray) -> list[float]:
    g = GRID
    h, _, _ = np.histogram2d(x, y, bins=[g["nx"], g["ny"]], range=[[g["x0"], g["x1"]], [g["y0"], g["y1"]]])
    cx, cy = (g["x1"] - g["x0"]) / g["nx"], (g["y1"] - g["y0"]) / g["ny"]
    h = gaussian_filter(h, sigma=(g["bandwidth_m"] / cx, g["bandwidth_m"] / cy), mode="constant")
    return list(np.round(h / (len(x) * cx * cy), 4).ravel()) if len(x) else [0.0] * (g["nx"] * g["ny"])


def shares(part: pd.DataFrame) -> dict:
    n = int(len(part))
    out = {"n": n, "masked": n < MASK_N}
    for d in DIRS:
        k = int((part["serve_dir"] == d).sum())
        lo, hi = wilson(k, n)
        out[d] = {"share": round(k / n, 4) if n else None, "count": k,
                  "ci_low": round(lo, 4) if n else None, "ci_high": round(hi, 4) if n else None}
    return out


def main() -> int:
    f, checks = load_first_serves()
    # Some pbp rows (49 matches) have no server_id: usable for aggregates and grids, not per player.
    checks["first_serves_without_server"] = int(f["server_name"].isna().sum())
    f["player_key"] = f["server_name"].map(lambda n: normalize_name(n) if isinstance(n, str) else None)
    names = f.dropna(subset=["server_name"]).groupby("player_key")["server_name"].agg(lambda s: display_name(sorted(s.unique(), key=lambda n: not any(c.islower() for c in n))[0]))
    served_in = f.loc[(f["is_fault"] == 0)]
    placed = served_in.loc[served_in["serve_dir"].isin(DIRS)]
    ctx_mask = {"regular": placed["regular"] == 1, "break_point": placed["break_point"],
                "set_point": placed["set_point"] == 1, "match_point": placed["match_point"] == 1, "tiebreak": placed["tiebreak"]}

    aggregates = []
    for g in ("all", "M", "W"):
        gm = (placed["gender"] == g) | (g == "all")
        for c in CONTEXTS:
            aggregates.append({"gender": g, "context": c, **shares(placed.loc[gm & ctx_mask[c]])})

    players = []
    for key, grp in placed.dropna(subset=["player_key"]).groupby("player_key"):
        bp = grp.loc[grp["break_point"]]
        if len(bp) < MIN_BP:
            continue
        players.append({"player": names[key], "gender": grp["gender"].iloc[0], "n_matches": int(grp["match_id"].nunique()),
                        "regular": shares(grp.loc[grp["regular"] == 1]), "break_point": shares(bp)})
    players.sort(key=lambda p: p["player"])

    nb = normalise_bounce(served_in.dropna(subset=["x_serve_bounce", "y_serve_bounce"]))
    deuce_y = nb.loc[nb["court_side"] == "DeuceCourt", "by_raw"]
    grids = []
    for g in ("all", "M", "W"):
        gm = (nb["gender"] == g) | (g == "all")
        reg, bpt = nb.loc[gm & (nb["regular"] == 1)], nb.loc[gm & nb["break_point"]]
        dr, db = density(reg["bx"].to_numpy(), reg["by"].to_numpy()), density(bpt["bx"].to_numpy(), bpt["by"].to_numpy())
        grids += [{"gender": g, "context": "regular", "n": int(len(reg)), "values": dr},
                  {"gender": g, "context": "break_point", "n": int(len(bpt)), "values": db},
                  {"gender": g, "context": "difference", "n": int(min(len(reg), len(bpt))),
                   "values": [round(b - a, 4) for a, b in zip(dr, db)]}]

    agg = {(a["gender"], a["context"]): a for a in aggregates}
    r_, b_ = agg[("all", "regular")], agg[("all", "break_point")]
    summary = (f"On break points, first serves that landed in went to the T {b_['T']['share']:.0%} of the time "
               f"(regular points {r_['T']['share']:.0%}), to the body {b_['Body']['share']:.0%} ({r_['Body']['share']:.0%}) "
               f"and wide {b_['Wide']['share']:.0%} ({r_['Wide']['share']:.0%}).")
    meta = {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros", "period": "2019–2021",
            "matches": int(f["match_id"].nunique()), "first_serves": int(len(f)), "first_serves_in": int(len(served_in)),
            "placed": int(len(placed)), "fault_share": round(float((f["is_fault"] == 1).mean()), 4),
            "checks": checks | {"bp_flag_agrees_with_score": round(float((f.loc[f["score_known"], "break_point"]
                                                                          == f.loc[f["score_known"], "bp_from_score"]).mean()), 4)},
            "contexts": {"break_point": "provided is_break_point", "tiebreak": "provided is_tiebreak",
                         "set_point": "winning the point would win the set for either player (derived from the score)",
                         "match_point": "set point that would also win the match", "regular": "none of the four"},
            "ci_method": "Wilson 95% (serves by the same player are not independent; intervals are optimistic)",
            "min_bp_first_serves": MIN_BP, "generated_by": "src/ch4_serve_pressure.py"}
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "he_serve_slope.json").write_text(json.dumps(
        {"summary": summary, "meta": meta, "directions": DIRS, "contexts": CONTEXTS, "aggregates": aggregates, "players": players},
        ensure_ascii=False, separators=(",", ":")))
    (OUT_DIR / "he_serve_bounce_grid.json").write_text(json.dumps(
        {"summary": summary, "meta": meta | {"alignment": "server at x < 0 hitting toward +x; ad-court serves mirrored (y → −y) "
                                              "so both service boxes overlap: centre line y = 0, singles sideline y = 4.115"},
         "grid": GRID | {"layout": "row-major, rows = x (depth from the net), cols = y (centre line → sideline)",
                         "units": "share of serves per m²"}, "grids": grids}, ensure_ascii=False, separators=(",", ":")))

    print("=== 4.1a serve pressure verification report ===")
    print(f"break-point rows (all serves) {checks['bp_rows_all_serves']:,} vs CLAUDE.md 18,464; distinct break points {checks['bp_points']:,}")
    print(f"first serves without a server id (kept for aggregates/grids, not per player): {checks['first_serves_without_server']:,}")
    print(f"BP flag agrees with score: {meta['checks']['bp_flag_agrees_with_score']:.2%}; matches without cumulative scores {checks['matches_without_scores']}")
    print(f"first serves {len(f):,}; in {len(served_in):,}; placed (direction) {len(placed):,}; fault share {meta['fault_share']:.1%}")
    counts = {c: agg[("all", c)]["n"] for c in CONTEXTS}
    print(f"context counts (placed first serves in, all): {counts}")
    print(f"players with ≥ {MIN_BP} BP first serves in: {len(players)} (M {sum(p['gender'] == 'M' for p in players)}, W {sum(p['gender'] == 'W' for p in players)})")
    print(f"deuce serves before mirroring: share with y > 0 = {(deuce_y > 0).mean():.1%}; after mirroring all y > 0: {(nb['by'] > 0).mean():.1%}")
    print(f"grids n: {[(g['gender'], g['context'], g['n']) for g in grids]}")
    for g in ("all", "M", "W"):
        print(f"  {g}: " + "; ".join(f"{c} T {agg[(g, c)]['T']['share']:.3f} B {agg[(g, c)]['Body']['share']:.3f} W {agg[(g, c)]['Wide']['share']:.3f} (n {agg[(g, c)]['n']})" for c in CONTEXTS))
    print("summary:", summary)
    for fn in ("he_serve_slope.json", "he_serve_bounce_grid.json"):
        print(f"{fn}: {(OUT_DIR / fn).stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
