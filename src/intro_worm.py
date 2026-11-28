"""Intro data: the 2025 Roland Garros men's final, point by point (sample C, one case match).

Per point: who served and won (names from player1/player2 via Svr and PtWinner, never by order), the score before
the point, rally length and how the point ended (from the same parse as the 2.1c Sankey), and the running
"Sinner points won - Alcaraz points won" (the worm). Championship points are found from the game / set logic:
a point where one player wins the match by winning it. Final set: 10-point tiebreak at 6-6 (Slam rule since 2022).

Outputs: Data/processed/intro/intro_worm.json (+ .md)
         Data/processed/intro/timeline_<match_id>.json (+ .md)   the slim timeline of tablecontent line 7
Run:     python src/intro_worm.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch4_winner_error import _wins_next_game, _wins_next_tb  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
RAW = ROOT / "Data" / "raw" / "mcp"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "intro"
MATCH = "20250608-M-Roland_Garros-F-Jannik_Sinner-Carlos_Alcaraz"
FOCAL = "Jannik Sinner"          # the worm is FOCAL − other; chosen for the y-axis direction only
FINAL_TB_TO, SET_TB_TO = 10, 7
METHODS = ["ace", "serve_winner", "winner", "forced_error", "unforced_error", "double_fault", "not_coded"]


# ---------- pure helpers (tested) ----------

def method_of(end: str, rally_count: float, server_won: bool) -> str:
    if end == "ace":
        return "ace"
    if end == "unreturnable" or (end in ("forced", "unforced") and rally_count == 1 and server_won):
        return "serve_winner"            # the serve was not returned into play
    return {"winner": "winner", "forced": "forced_error", "unforced": "unforced_error", "double_fault": "double_fault"}.get(end, "not_coded")


def wins_match_if_won(sets_me: int, sets_op: int, gm_me: int, gm_op: int, pts_me: str, pts_op: str, best_of: int) -> bool:
    """Would the player with these scores (before the point) win the match by winning this point?"""
    need = best_of // 2 + 1
    if sets_me + 1 < need:
        return False
    if gm_me == 6 and gm_op == 6:
        to = FINAL_TB_TO if sets_me + sets_op == best_of - 1 else SET_TB_TO
        return _wins_next_tb(int(pts_me), int(pts_op), to)
    return _wins_next_game(pts_me, pts_op) and gm_me + 1 >= 6 and gm_me + 1 - gm_op >= 2


def running_diff(winners: list[str], focal: str) -> list[int]:
    return list(np.cumsum([1 if w == focal else -1 for w in winners]))


# ---------- build ----------

def build() -> tuple[dict, dict, dict]:
    m = pd.read_csv(SHARED / "matches_mcp.csv").set_index("match_id").loc[MATCH]
    p1, p2 = m["player1"], m["player2"]
    other = p2 if FOCAL == p1 else p1
    mp = pd.read_parquet(INTERIM / "mcp_points_M.parquet")
    pts = mp.loc[mp["match_id"] == MATCH].sort_values("Pt").reset_index(drop=True)
    pp = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "end", "rally_count", "parse_ok"])
    pts = pts.merge(pp.loc[pp["match_id"] == MATCH], on=["match_id", "Pt"], how="left")
    name = {1: p1, 2: p2}
    best_of = int(m["best_of_mcp"])

    rows = []
    for r in pts.itertuples():
        server, winner = name[int(r.Svr)], name[int(r.PtWinner)]
        s_pts, r_pts = str(r.Pts).split("-")
        # Player-side scores (Set1/Gm1 belong to player1; Pts is server-first).
        sets = {p1: int(r.Set1), p2: int(r.Set2)}
        games = {p1: int(r.Gm1), p2: int(r.Gm2)}
        ptsd = {server: s_pts, (p2 if server == p1 else p1): r_pts}
        cp = {pl: wins_match_if_won(sets[pl], sets[op], games[pl], games[op], ptsd[pl], ptsd[op], best_of)
              for pl, op in ((p1, p2), (p2, p1))}
        rows.append({"n": int(r.Pt), "set": int(r.Set1 + r.Set2 + 1), "sets_before": {p1: sets[p1], p2: sets[p2]},
                     "games_before": {p1: games[p1], p2: games[p2]}, "points_before": r.Pts, "tiebreak": games[p1] == 6 and games[p2] == 6,
                     "server": server, "winner": winner, "rally": None if pd.isna(r.rally_count) else int(r.rally_count),
                     "method": method_of(r.end if isinstance(r.end, str) else "", r.rally_count, winner == server),
                     "championship_point_for": next((pl for pl, v in cp.items() if v), None)})
    diff = running_diff([x["winner"] for x in rows], FOCAL)
    tally = {p1: 0, p2: 0}
    for x, dv in zip(rows, diff):
        tally[x["winner"]] += 1
        x["diff"] = int(dv)
        x["won_so_far"] = dict(tally)

    # Sets: boundaries and the score at the end of each set.
    sets_out = []
    for sn, grp in pd.DataFrame(rows).groupby("set"):
        last = grp.iloc[-1]
        games = dict(last["games_before"])
        games[last["winner"]] += 1
        s = {"set": int(sn), "first": int(grp["n"].iloc[0]), "last": int(grp["n"].iloc[-1]), "winner": last["winner"],
             "games": games, "other": other, "tiebreak": bool(last["tiebreak"])}
        if last["tiebreak"]:
            a, b = (int(v) for v in str(last["points_before"]).split("-"))
            srv_won = last["winner"] == last["server"]
            loser_pts = b if srv_won else a
            s["tiebreak_loser_points"] = loser_pts
        sets_out.append(s)
    champion = m["winner"]
    derived = " ".join(f"{s['games'][champion]}-{s['games'][p2 if champion == p1 else p1]}" + (f"({s['tiebreak_loser_points']})" if s["tiebreak"] else "")
                       for s in sets_out)

    # Championship points: saved ones and the one converted.
    cps = [x for x in rows if x["championship_point_for"]]
    annotations = [{"n": x["n"], "kind": "championship_point", "player": x["championship_point_for"], "saved": x["winner"] != x["championship_point_for"],
                    "score": f"set {x['set']}, games {x['games_before'][p1]}-{x['games_before'][p2]} ({p1.split()[-1]}-{p2.split()[-1]}), points {x['points_before']} (server {x['server'].split()[-1]} first)"}
                   for x in cps]

    ov = pd.read_csv(RAW / "charting-m-stats-Overview.csv")
    ov = ov.loc[(ov["match_id"] == MATCH) & (ov["set"] == "Total")].set_index("player")
    ov_total = {pl: int(ov.loc[pl, "first_won"] + ov.loc[pl, "second_won"] + ov.loc[pl, "return_pts_won"]) for pl in (p1, p2)}

    n = len(rows)
    serve3 = sum(1 for x in rows if x["winner"] == x["server"] and x["rally"] is not None and x["rally"] <= 3)
    n_rally = sum(1 for x in rows if x["rally"] is not None)
    loser = m["loser"]
    more = max(tally, key=tally.get)
    headline = (f"{n} points; the loser won more ({loser.split()[-1]} {tally[loser]}, {champion.split()[-1]} {tally[champion]})"
                if more == loser and tally[loser] != tally[champion]
                else f"{n} points; the champion won {tally[champion] - tally[loser]} more ({champion.split()[-1]} {tally[champion]}, {loser.split()[-1]} {tally[loser]})")
    saved = [a for a in annotations if a["saved"]]
    summary = {
        "headline": headline, "points": n, "points_won": tally, "difference_focal_minus_other": diff[-1],
        "champion": champion, "loser": loser, "score_official": m["score"], "score_derived": derived,
        "server_won_within_3_shots": round(serve3 / n_rally, 4), "server_won_within_3_shots_n": [serve3, n_rally],
        "championship_points_saved": len(saved), "championship_points_saved_by": champion if saved and saved[0]["player"] != champion else None,
        "max_lead": {FOCAL: int(max(diff)), other: int(-min(diff))},
    }
    meta = {"sample": "C", "match_id": MATCH, "event": f"{m['year']} {m['tournament']} {m['round']}", "surface": m["surface"],
            "focal": FOCAL, "other": other, "diff_definition": f"{FOCAL} points won − {other} points won, after each point",
            "methods": METHODS, "method_rules": {"serve_winner": "unreturnable serve, or a forced / unforced return error (rally length 1, server won)",
                                                 "not_coded": "MCP shot code without an outcome (no rally length or method)"},
            "server_within_3": "points the server won with rally length ≤ 3 (MCP count: serve included, error shot excluded) ÷ points with a rally length",
            "championship_point": f"winning the point would win the match for that player (final set: {FINAL_TB_TO}-point tiebreak at 6-6)",
            "checks": {"points": n, "points_coded": int(pts["end"].fillna("").ne("").sum()), "sankey_points": 382,
                       "uncoded_points": [x["n"] for x in rows if x["method"] == "not_coded"],
                       "pt_continuous": bool((pts["Pt"].diff().dropna() == 1).all()),
                       "points_won_vs_overview": {pl: [tally[pl], ov_total[pl]] for pl in (p1, p2)},
                       "set_score_matches_official": derived == m["score"]},
            "generated_by": "src/intro_worm.py"}
    worm = {"summary": summary, "meta": meta, "facets": {"gender": "M", "surface": m["surface"], "tier": m["tier"]},
            "sets": [{k: v for k, v in s.items() if k != "other"} for s in sets_out], "annotations": annotations, "points": rows}
    timeline = {"match_id": MATCH, "players": [p1, p2], "facets": worm["facets"],
                "points": [{"n": x["n"], "server": x["server"], "winner": x["winner"], "won_so_far": x["won_so_far"],
                            "sets_before": x["sets_before"], "games_before": x["games_before"], "points_before": x["points_before"]} for x in rows]}
    return worm, timeline, ov_total


def main() -> int:
    worm, timeline, _ = build()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    s, ck = worm["summary"], worm["meta"]["checks"]
    print("=== Intro worm verification report ===")
    print(f"points {ck['points']} (Pt continuous: {ck['pt_continuous']}); coded {ck['points_coded']} vs Sankey {ck['sankey_points']}; uncoded points {ck['uncoded_points']}")
    print(f"points won vs Overview: {ck['points_won_vs_overview']}")
    print(f"set score derived '{s['score_derived']}' vs official '{s['score_official']}': {ck['set_score_matches_official']}")
    for a in worm["annotations"]:
        print(f"  championship point #{a['n']} for {a['player']}: {'saved' if a['saved'] else 'converted'} — {a['score']}")
    print(f"server won within 3 shots: {s['server_won_within_3_shots']:.1%} {s['server_won_within_3_shots_n']}; max lead {s['max_lead']}")
    print("headline:", s["headline"])
    for name, doc in (("intro_worm.json", worm), (f"timeline_{worm['meta']['match_id']}.json", timeline)):
        p = OUT_DIR / name
        # numpy scalars (from pandas) are written as plain numbers
        p.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), default=lambda o: o.item() if hasattr(o, "item") else str(o)))
        print(f"size {p.stat().st_size / 1024:.0f} KB -> {p}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
