"""Intro 0.1–0.4 data: win probability, leverage and rallies of the 2025 Roland Garros final (sample C).

Reuses the point table of `intro_worm.json` (385 points; 3 have no outcome code and stay "not_coded").

Markov model (standard independent-points tennis model): each player wins a point on serve with a fixed probability.
Rules as this match: best of five; tiebreak at 6-6 to 7 points in sets 1–4 and to 10 in set 5. Service alternates by
game; a tiebreak counts as a game served by its first server; in a tiebreak the serve changes after the first point and
then every two points; the next set starts with the other player serving.
Two inputs for the serve probabilities: (a) this match (Overview serve points won / serve points); (b) the same players
in their other 2024–25 charted matches (sample M, this final excluded) — a sensitivity check.

  P[k]        P(Sinner wins the match) after k points (k = 0 is before the first point; k = 385 is 0, match over)
  leverage[n] P(win | Sinner wins point n) − P(win | Sinner loses point n), from the state before point n

Checks: totals vs Overview; set scores vs the official score; the one-point transition reproduces every next row;
Monte Carlo at 0–0 (100,000 simulated matches, seed 42) within 1 percentage point of the model.

Output: Data/processed/intro/intro_winprob.json (+ .md)
Run:    python src/intro_winprob.py [--sims 100000]
"""
from __future__ import annotations

import argparse
import json
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch2_serve_minimax import runs_z, side_from_score  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
INTRO = ROOT / "Data" / "processed" / "intro"
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
RUNS = ROOT / "Data" / "processed" / "ch2" / "mcp_minimax_runs.json"
OUT = INTRO / "intro_winprob.json"
SETS_TO_WIN, TB_TO, FINAL_TB_TO, SEED = 3, 7, 10, 42
GAME_LABEL = {0: "0", 1: "15", 2: "30", 3: "40"}
FINAL_LINE = "He won one point fewer, and the title."


# ---------- Markov model (pure) ----------

class Model:
    """P(S wins the match) for two players S (focal) and A; p[x] = P(x wins a point on own serve)."""

    def __init__(self, p_s: float, p_a: float):
        self.p = {"S": p_s, "A": p_a}
        self.game = lru_cache(maxsize=None)(self._game)
        self.tb = lru_cache(maxsize=None)(self._tb)
        self.game_start = lru_cache(maxsize=None)(self._game_start)

    @staticmethod
    def other(x: str) -> str:
        return "A" if x == "S" else "S"

    def _game(self, ps: float, a: int, b: int) -> float:
        """P(server wins the game) from a–b (server first), server point probability ps."""
        if a >= 4 and a - b >= 2:
            return 1.0
        if b >= 4 and b - a >= 2:
            return 0.0
        if a >= 3 and b >= 3:
            q = 1 - ps
            deuce = ps * ps / (ps * ps + q * q)
            return deuce if a == b else ps + q * deuce if a > b else ps * deuce
        return ps * self.game(ps, a + 1, b) + (1 - ps) * self.game(ps, a, b + 1)

    def tb_server(self, first: str, n: int) -> str:
        """Server of tiebreak point n (0-based): first, then two each."""
        return first if ((n + 1) // 2) % 2 == 0 else self.other(first)

    def win_point(self, server: str) -> float:
        """P(S wins a point) when `server` serves."""
        return self.p["S"] if server == "S" else 1 - self.p["A"]

    def _tb(self, i: int, j: int, first: str, to: int) -> float:
        """P(S wins the tiebreak) from S i – A j points."""
        if i >= to and i - j >= 2:
            return 1.0
        if j >= to and j - i >= 2:
            return 0.0
        if i == j and i >= to - 1:
            # From a tie the next two points have different servers, and the pattern repeats.
            w1, w2 = self.win_point(self.tb_server(first, i + j)), self.win_point(self.tb_server(first, i + j + 1))
            win2, lose2 = w1 * w2, (1 - w1) * (1 - w2)
            return win2 / (win2 + lose2)
        w = self.win_point(self.tb_server(first, i + j))
        return w * self.tb(i + 1, j, first, to) + (1 - w) * self.tb(i, j + 1, first, to)

    def new_set(self, sets_s: int, sets_a: int, server: str) -> float:
        if sets_s == SETS_TO_WIN:
            return 1.0
        if sets_a == SETS_TO_WIN:
            return 0.0
        return self.game_start(sets_s, sets_a, 0, 0, server)

    def after_game(self, sets_s: int, sets_a: int, gs: int, ga: int, next_server: str) -> float:
        if gs >= 6 and gs - ga >= 2:
            return self.new_set(sets_s + 1, sets_a, next_server)
        if ga >= 6 and ga - gs >= 2:
            return self.new_set(sets_s, sets_a + 1, next_server)
        return self.game_start(sets_s, sets_a, gs, ga, next_server)

    def _game_start(self, sets_s: int, sets_a: int, gs: int, ga: int, server: str) -> float:
        if gs == 6 and ga == 6:
            return self.in_tiebreak(sets_s, sets_a, 0, 0, server)
        hold = self.game(self.p[server], 0, 0)
        s_wins = hold if server == "S" else 1 - hold
        nxt = self.other(server)
        return s_wins * self.after_game(sets_s, sets_a, gs + 1, ga, nxt) + (1 - s_wins) * self.after_game(sets_s, sets_a, gs, ga + 1, nxt)

    def in_tiebreak(self, sets_s: int, sets_a: int, i: int, j: int, first: str) -> float:
        to = FINAL_TB_TO if sets_s + sets_a == 2 * SETS_TO_WIN - 2 else TB_TO
        t = self.tb(i, j, first, to)
        nxt = self.other(first)
        return t * self.new_set(sets_s + 1, sets_a, nxt) + (1 - t) * self.new_set(sets_s, sets_a + 1, nxt)

    def prob(self, st: dict) -> float:
        """P(S wins the match) from a state (see `state_from_row`)."""
        if st["sets_s"] == SETS_TO_WIN:
            return 1.0
        if st["sets_a"] == SETS_TO_WIN:
            return 0.0
        if st["tb"]:
            return self.in_tiebreak(st["sets_s"], st["sets_a"], st["pts_s"], st["pts_a"], st["tb_first"])
        srv = st["server"]
        a, b = (st["pts_s"], st["pts_a"]) if srv == "S" else (st["pts_a"], st["pts_s"])
        hold = self.game(self.p[srv], a, b)
        s_wins = hold if srv == "S" else 1 - hold
        nxt = self.other(srv)
        return (s_wins * self.after_game(st["sets_s"], st["sets_a"], st["games_s"] + 1, st["games_a"], nxt)
                + (1 - s_wins) * self.after_game(st["sets_s"], st["sets_a"], st["games_s"], st["games_a"] + 1, nxt))


def next_state(st: dict, winner: str, model: Model) -> dict:
    """The state after one point won by `winner` ("S" or "A")."""
    s = dict(st)
    s["pts_s" if winner == "S" else "pts_a"] += 1
    if s["tb"]:
        to = FINAL_TB_TO if s["sets_s"] + s["sets_a"] == 2 * SETS_TO_WIN - 2 else TB_TO
        i, j = s["pts_s"], s["pts_a"]
        if (i >= to and i - j >= 2) or (j >= to and j - i >= 2):
            s["sets_s" if i > j else "sets_a"] += 1
            s.update(games_s=0, games_a=0, pts_s=0, pts_a=0, tb=False, server=model.other(s["tb_first"]), tb_first=None)
        else:
            s["server"] = model.tb_server(s["tb_first"], i + j)
        return s
    i, j = s["pts_s"], s["pts_a"]
    if (i >= 4 and i - j >= 2) or (j >= 4 and j - i >= 2):
        s["games_s" if i > j else "games_a"] += 1
        s.update(pts_s=0, pts_a=0, server=model.other(s["server"]))
        gs, ga = s["games_s"], s["games_a"]
        if (gs >= 6 and gs - ga >= 2) or (ga >= 6 and ga - gs >= 2):
            s["sets_s" if gs > ga else "sets_a"] += 1
            s.update(games_s=0, games_a=0)
        elif gs == 6 and ga == 6:
            s.update(tb=True, tb_first=s["server"])
    elif i >= 3 and j >= 3 and i == j:
        s.update(pts_s=3, pts_a=3)          # back to deuce
    return s


def state_from_row(row: dict, focal: str, other: str) -> dict:
    """MCP state before a point (intro_worm row) -> model state; Pts is server-first."""
    srv = "S" if row["server"] == focal else "A"
    a, b = row["points_before"].split("-")
    if row["tiebreak"]:
        ps, pr = int(a), int(b)
    else:
        conv = {"0": 0, "15": 1, "30": 2, "40": 3, "AD": 4}
        ps, pr = conv[a], conv[b]
        if ps == 4 or pr == 4:
            ps, pr = (4, 3) if ps == 4 else (3, 4)
    pts_s, pts_a = (ps, pr) if srv == "S" else (pr, ps)
    st = {"sets_s": row["sets_before"][focal], "sets_a": row["sets_before"][other], "games_s": row["games_before"][focal],
          "games_a": row["games_before"][other], "pts_s": pts_s, "pts_a": pts_a, "server": srv, "tb": bool(row["tiebreak"]), "tb_first": None}
    if st["tb"]:
        n = pts_s + pts_a
        st["tb_first"] = srv if ((n + 1) // 2) % 2 == 0 else Model.other(srv)
    return st


def same_state(a: dict, b: dict) -> bool:
    keys = ["sets_s", "sets_a", "games_s", "games_a", "pts_s", "pts_a", "server", "tb"]
    return all(a[k] == b[k] for k in keys)


def simulate(model: Model, n: int, seed: int) -> float:
    """Monte Carlo: n matches point by point from 0–0 with S serving first and A serving first (half each)."""
    rng = np.random.default_rng(seed)
    wins = 0
    for k in range(n):
        st = {"sets_s": 0, "sets_a": 0, "games_s": 0, "games_a": 0, "pts_s": 0, "pts_a": 0,
              "server": "S" if k % 2 == 0 else "A", "tb": False, "tb_first": None}
        draws = rng.random(600)
        d = 0
        while st["sets_s"] < SETS_TO_WIN and st["sets_a"] < SETS_TO_WIN:
            if d == len(draws):
                draws, d = rng.random(600), 0
            st = next_state(st, "S" if draws[d] < model.win_point(st["server"]) else "A", model)
            d += 1
        wins += st["sets_s"] == SETS_TO_WIN
    return wins / n


# ---------- build ----------

def serve_rates(match_id: str, players: list[str]) -> dict:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    ov = pd.read_csv(RAW / "charting-m-stats-Overview.csv")
    ov = ov.loc[(ov["set"] == "Total") & ov["match_id"].isin(set(m["match_id"]))]
    ov = ov.assign(won=ov["first_won"] + ov["second_won"])
    out = {}
    for p in players:
        t = ov.loc[(ov["player"] == p) & (ov["match_id"] == match_id)]
        o = ov.loc[(ov["player"] == p) & (ov["match_id"] != match_id)]
        out[p] = {"match": {"won": int(t["won"].sum()), "points": int(t["serve_pts"].sum())},
                  "charted": {"won": int(o["won"].sum()), "points": int(o["serve_pts"].sum()), "matches": int(o["match_id"].nunique())}}
        for k in ("match", "charted"):
            out[p][k]["p"] = out[p][k]["won"] / out[p][k]["points"]
    return out


def shots_for(match_id: str) -> dict:
    s = pd.read_parquet(INTERIM / "shots.parquet", columns=["match_id", "Pt", "shot_idx", "serve_no", "hitter_name", "stroke", "category", "side", "direction", "depth", "outcome"])
    s = s.loc[s["match_id"] == match_id].sort_values(["Pt", "serve_no", "shot_idx"])
    out = {}
    for pt, g in s.groupby("Pt"):
        out[int(pt)] = [[r.hitter_name.split()[-1], int(r.shot_idx), int(r.serve_no), r.category, r.side if isinstance(r.side, str) else None,
                         str(r.direction) if pd.notna(r.direction) else None, str(r.depth) if pd.notna(r.depth) else None, r.outcome]
                        for r in g.itertuples()]
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sims", type=int, default=100_000)
    args = ap.parse_args()
    worm = json.loads((INTRO / "intro_worm.json").read_text())
    focal, other = worm["meta"]["focal"], worm["meta"]["other"]
    pts = worm["points"]
    rates = serve_rates(worm["meta"]["match_id"], [focal, other])
    models = {k: Model(rates[focal][k]["p"], rates[other][k]["p"]) for k in ("match", "charted")}

    states = [state_from_row(p, focal, other) for p in pts]
    # The transition must reproduce every next row (checks the rules and the parse together).
    mism = [p["n"] for p, st, nxt in zip(pts[:-1], states[:-1], states[1:])
            if not same_state(next_state(st, "S" if p["winner"] == focal else "A", models["match"]), nxt)]
    final = next_state(states[-1], "S" if pts[-1]["winner"] == focal else "A", models["match"])

    prob = {k: [m.prob(st) for st in states] + [m.prob(final)] for k, m in models.items()}
    lev = {k: [m.prob(next_state(st, "S", m)) - m.prob(next_state(st, "A", m)) for st in states] for k, m in models.items()}
    shots = shots_for(worm["meta"]["match_id"])

    points = []
    for i, p in enumerate(pts):
        points.append({**{k: p[k] for k in ("n", "set", "sets_before", "games_before", "points_before", "tiebreak", "server", "winner",
                                             "rally", "method", "championship_point_for", "won_so_far")},
                       "lev_match": lev["match"][i], "lev_charted": lev["charted"][i], "shots": shots.get(p["n"], [])})

    cps = [a for a in worm["annotations"] if a["kind"] == "championship_point"]
    cp_rows = [{"n": a["n"], "player": a["player"], "saved": a["saved"], "score": a["score"],
                "p_before": {k: prob[k][a["n"] - 1] for k in prob}} for a in cps]
    top = sorted(points, key=lambda q: -q["lev_match"])[:20]
    lev_tot = {k: {pl: float(sum(q[f"lev_{k}"] for q in points if q["winner"] == pl)) for pl in (focal, other)} for k in ("match", "charted")}

    # Game: Sinner's first 20 deuce-court first serves to T or Wide, in time order.
    s = pd.read_parquet(INTERIM / "shots.parquet", columns=["match_id", "Pt", "serve_no", "category", "hitter_name", "direction"])
    sv = s.loc[(s["match_id"] == worm["meta"]["match_id"]) & (s["category"] == "serve") & (s["serve_no"] == 1) & (s["hitter_name"] == focal)
               & s["direction"].isin(["T", "wide"])].sort_values("Pt")
    byn = {p["n"]: p for p in pts}
    sv = sv.assign(side=[side_from_score(byn[n]["points_before"], byn[n]["tiebreak"]) for n in sv["Pt"]])
    court = "deuce"
    pool = sv.loc[sv["side"] == "deuce"]
    if len(pool) < 20:
        pool, court = sv, "both (deuce court had fewer than 20)"
    pool = pool.head(20)
    game_serves = [{"n": int(r.Pt), "direction": "T" if r.direction == "T" else "Wide", "side": r.side,
                    "sets_before": byn[r.Pt]["sets_before"], "games_before": byn[r.Pt]["games_before"], "points_before": byn[r.Pt]["points_before"]}
                   for r in pool.itertuples()]
    z_pro = np.array([q["z"] for q in json.loads(RUNS.read_text())["sequences"]])
    edges = np.arange(-4.5, 5.01, 0.5)
    sinner_z = runs_z(["T" if g["direction"] == "T" else "Wide" for g in game_serves])

    # Checks.
    ov_tot = {pl: rates[pl]["match"]["won"] + (rates[{focal: other, other: focal}[pl]]["match"]["points"] - rates[{focal: other, other: focal}[pl]]["match"]["won"])
              for pl in (focal, other)}
    sims = {k: simulate(m, args.sims, SEED) for k, m in models.items()} if args.sims else {}
    pre = {k: 0.5 * (m.prob({**states[0], "server": "S"}) + m.prob({**states[0], "server": "A"})) for k, m in models.items()}
    checks = {
        "points": len(pts), "not_coded": [p["n"] for p in pts if p["method"] == "not_coded"],
        "points_won_vs_overview": {pl: [pts[-1]["won_so_far"][pl], ov_tot[pl]] for pl in (focal, other)},
        "score_derived_equals_official": worm["summary"]["score_derived"] == worm["summary"]["score_official"],
        "transition_mismatches": mism, "final_state_sets": [final["sets_s"], final["sets_a"]],
        "p_at_385": {k: prob[k][-1] for k in prob},
        "monte_carlo": {k: {"markov_0_0_server_random": pre[k], "simulated": sims.get(k), "n": args.sims, "seed": SEED,
                            "abs_diff_pp": None if k not in sims else abs(pre[k] - sims[k]) * 100} for k in models},
        "symmetry_equal_p": Model(0.6, 0.6).prob({**states[0], "server": "S"}) + Model(0.6, 0.6).prob({**states[0], "server": "A"}),
    }
    summary = {
        "players": [focal, other], "points_won": pts[-1]["won_so_far"], "score": worm["summary"]["score_official"],
        "champion": worm["summary"]["champion"], "final_text": f"{worm['summary']['champion'].split()[-1]} wins {worm['summary']['score_official']}",
        "final_line": FINAL_LINE, "championship_points": cp_rows,
        "top20": [{"n": q["n"], "lev_match": q["lev_match"], "winner": q["winner"], "set": q["set"]} for q in top],
        "leverage_totals": lev_tot,
        "p_start": {k: prob[k][0] for k in prob},
    }
    data = {"summary": summary,
            "meta": {"sample": "C", "match_id": worm["meta"]["match_id"], "event": worm["meta"]["event"], "focal": focal, "other": other,
                     "model": "independent points; best of five; tiebreak to 7 at 6-6 in sets 1–4, to 10 in set 5; service alternates by game, "
                              "tiebreak serve changes after point 1 then every 2; next set opens with the other server",
                     "inputs": {pl: {k: {kk: vv for kk, vv in rates[pl][k].items()} for k in ("match", "charted")} for pl in (focal, other)},
                     "input_labels": {"match": "this match", "charted": "2024–25 charted matches (this final excluded)"},
                     "prob_definition": "P(Sinner wins the match) after k points; k = 0 before the first point",
                     "leverage_definition": "P(win | Sinner wins the point) − P(win | Sinner loses it), from the state before the point",
                     "game": {"court": court, "rule": "Sinner's first serves to T or Wide (faults included), first 20 in time order"},
                     "checks": checks, "generated_by": "src/intro_winprob.py"},
            "facets": worm["facets"], "sets": worm["sets"],
            "prob": prob, "points": points,
            "game": {"serves": game_serves, "sinner_z": sinner_z,
                     "pro_z": {"source": "2.1d runs test, MCP first-serve sequences", "edges": edges.round(2).tolist(),
                               "counts": np.histogram(np.clip(z_pro, edges[0], edges[-1] - 1e-9), bins=edges)[0].tolist(),
                               "n": int(len(z_pro)), "share_abs_ge_196": float((np.abs(z_pro) >= 1.96).mean())}}}

    print("=== Intro win probability verification report ===")
    print(f"serve rates: { {pl: {k: round(rates[pl][k]['p'], 4) for k in ('match', 'charted')} for pl in (focal, other)} }")
    print(f"points {len(pts)}; not coded {checks['not_coded']}; totals vs Overview {checks['points_won_vs_overview']}; score check {checks['score_derived_equals_official']}")
    print(f"transition mismatches: {mism}; final sets {checks['final_state_sets']}; P at 385 {checks['p_at_385']}")
    for k, v in checks["monte_carlo"].items():
        print(f"  [{k}] Markov 0-0 {v['markov_0_0_server_random']:.4f}  Monte Carlo {v['simulated']}  |diff| {v['abs_diff_pp']} pp")
    print(f"symmetry (equal p, both first servers) sums to {checks['symmetry_equal_p']:.6f} (expect 1)")
    for c in cp_rows:
        print(f"  CP #{c['n']} {c['player']}: P(Sinner) before = {c['p_before']['match']:.3f} (charted {c['p_before']['charted']:.3f}), saved {c['saved']}")
    print(f"top leverage points: {[(q['n'], round(q['lev_match'], 3), q['winner'].split()[-1]) for q in top[:8]]}")
    print(f"leverage totals: {lev_tot}; game serves {len(game_serves)} ({court}), Sinner z {sinner_z}")
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    OUT.with_suffix(".md").write_text(doc_md(data))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT} (+ .md)")
    return 0


def doc_md(d: dict) -> str:
    """Field documentation written next to the JSON (CLAUDE.md: every output has a same-name .md)."""
    m, s, c = d["meta"], d["summary"], d["meta"]["checks"]
    inp = m["inputs"]
    rates = "; ".join(f"{pl}: this match {v['match']['won']}/{v['match']['points']} = {v['match']['p']:.3f}, "
                      f"charted {v['charted']['won']}/{v['charted']['points']} in {v['charted']['matches']} matches = {v['charted']['p']:.3f}"
                      for pl, v in inp.items())
    mc = c["monte_carlo"]
    return f"""# intro_winprob.json

Data for the **Introduction 0.1–0.4** (scoreboard, win-probability curve, leverage bubbles, championship-point replay)
and the serve-guessing game. Generated by `src/intro_winprob.py` (log: `Data/interim/logs/intro_winprob.log`;
tests: `tests/test_intro_winprob.py`). Reuses the point table of `intro_worm.json` (see `intro_worm.md`).

## Sample (C, one case match)
`{m['match_id']}`: {s['final_text']}, {m['event']}, clay. {c['points']} points; {len(c['not_coded'])} without an outcome
code ({', '.join(map(str, c['not_coded']))}), kept as `not_coded` (winner known, no rally length). In charted matches:
MCP volunteer coding.

## Model
- Standard independent-points tennis Markov model: {m['model']}.
- Inputs (serve points won ÷ serve points, MCP Overview, set = Total): {rates}.
  - `match` = this final; `charted` = the same players' other 2024–25 charted matches in sample M (this final excluded),
    a sensitivity check only.
- `prob.match[k]`, `prob.charted[k]` (k = 0…{c['points']}): {m['prob_definition']}. Before point 1 the server is
  known (P = {s['p_start']['match']:.3f} with this-match inputs).
- `lev_*`: {m['leverage_definition']}.

## Checks (`meta.checks`)
- Points won vs Overview (derived, Overview): {c['points_won_vs_overview']}.
- Set scores derived from the points equal the official score: {c['score_derived_equals_official']}.
- The one-point transition reproduces every next row: mismatches {c['transition_mismatches'] or 'none'}.
- P at k = {c['points']}: {c['p_at_385']} (match over).
- Monte Carlo from 0–0 ({mc['match']['n']:,} matches, seed {mc['match']['seed']}, first server random): this match
  {mc['match']['simulated']} vs model {mc['match']['markov_0_0_server_random']:.4f} (|diff| {mc['match']['abs_diff_pp']:.2f} pp);
  charted {mc['charted']['simulated']} vs {mc['charted']['markov_0_0_server_random']:.4f} (|diff| {mc['charted']['abs_diff_pp']:.2f} pp).

## Fields
- `summary`: players, points_won, score, champion, final_text, final_line (scoreboard text at k = {c['points']}),
  championship_points[] (n, player, saved, score, p_before.match/charted = P(Sinner wins) before that point),
  top20[] (n, lev_match, winner, set; by this-match leverage), leverage_totals.match/charted (sum of leverage of the
  points each player won), p_start.
- `meta`: definitions, model inputs, `input_labels`, `game` (court and rule), `checks`.
- `facets`: gender, surface, tier. `sets[]`: set, first, last (point numbers), winner, games, tiebreak, tiebreak_loser_points.
- `prob`: `match`, `charted` — arrays of length {c['points'] + 1}.
- `points[]`: n, set, sets_before, games_before (by player), points_before (MCP `Pts`, **server first**; tiebreak
  points in tiebreaks), tiebreak, server, winner (from `PtWinner`), rally (shots incl. serve, excl. the error shot),
  method (ace, serve_winner, winner, forced_error, unforced_error, double_fault, not_coded), championship_point_for,
  won_so_far (after the point), lev_match, lev_charted, shots[].
- `points[].shots[]`: `[hitter surname, shot_idx (0 = serve), serve_no (1/2), category, wing (fh/bh/null), direction,
  depth, outcome]` from `Data/interim/shots.parquet` (S2 parser). Serve direction wide/body/T; other shots MCP 1/2/3
  (to a right-hander's forehand side / middle / backhand side); depth MCP 7/8/9 (shallow / deep / very deep), mostly
  coded on returns only; null = not coded. Faulted first serves appear as serve_no 1 rows before the second serve.
- `game.serves[]` ({len(d['game']['serves'])}): n, direction (T/Wide), side, sets_before, games_before, points_before.
  Rule: {m['game']['rule']}; court: {m['game']['court']}.
- `game.sinner_z`: Wald–Wolfowitz runs test on those serves (switches, expected, z; z > 0 = switches more often than
  independent choice). `game.pro_z`: histogram (edges, counts, n = {d['game']['pro_z']['n']:,}) of z for MCP first-serve
  sequences of Figure 2.1d (`ch2/mcp_minimax_runs.json`).

## Caveats
One match; the model assumes independent points with fixed serve probabilities, so the curve shows how the score
moved the odds under that assumption, not the players' true chances. MCP direction and depth are codes, not
coordinates: the replay court is schematic. Licence CC BY-NC-SA 4.0 — Jeff Sackmann / Tennis Abstract (Match Charting
Project).
"""


if __name__ == "__main__":
    sys.exit(main())
