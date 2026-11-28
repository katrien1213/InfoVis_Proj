"""Chapter 5 data: the conclusion ledger (rows for 5.1 so far) and the tilt of the 5.1 chessboard.

No main result is re-estimated here. Every number is read from a chapter's processed JSON; the only arithmetic is
sums of reported counts, differences of reported rates, and combining reported Wilson intervals (Newcombe hybrid
score interval for a difference of two independent proportions). Each row records its source figure, file and field.

Rows on the main axis (percentage points; levels naive / same player, same match / same score):
  choice_1_1a        1.1a  hitter's points won, second shot to the same zone − otherwise                     H
  choice_1_1b        1.1b  hitter's points won, widest vs straightest fifth of rally-shot angles             H
  choice_2_1d        2.1d  T vs Wide first-serve win-rate gap beyond chance (gap_mean − gap_mean_null)        M
  choice_2_1e_m/_h   2.1e  repeated − switched first-serve direction: pooled / per server × match × side      M, H
  choice_4_2         4.2   riskiest − safest fifth of players, high-pressure points won: raw / vs own baseline M
  structure_2_1b     2.1b  server's points won − 50%                                                          M
  structure_2_1b_11  2.1b  same, rallies of 11+ shots                                                         M
  skill_3_1a         3.1a  share of points won, Top 10 − outside the top 100                                  M
  pressure_4_2b      4.2b  server's points won, break points − other points: pooled / paired / score          M
  pressure_4_2c      4.2c  first serves in, break points − other points: pooled / same player                 H
  pressure_4_2d      4.2d  server's points won on break points (same score: biased by construction, not drawn) H
Note-column rows (not pp): choice_2_2c (r), note_3_1a_rho_m/_w (ρ), note_4_2c_speed (km/h), note_4_2d_depth (cm).
Rows without a corrected version repeat one estimate at all levels (no_correction); rows with a same-player version
but no score control carry it to the third level (carried: true).

Board (5.1): two tilt axes, cumulative over four steps —
  serve axis (front–back, + = slopes down toward the server): 2.1b, then + 4.2d same-match (negative, tilts back);
  skill axis (left–right, + = slopes down toward the stronger player): 3.1a.
  angle = pp × DEG_PER_PP (illustrative, not a measurement).

Output: Data/processed/ch5/conclusion_ledger.json (+ .md)
Run:    python src/ch5_ledger.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "Data" / "processed"
OUT = PROC / "ch5" / "conclusion_ledger.json"
DEG_PER_PP = 1.2   # tablecontent.md's example is 0.6; at 0.6 the serve tilts the board only ~7°, hard to see
LEVELS = ("naive", "same_match", "same_score")


def load(rel: str) -> dict:
    return json.loads((PROC / rel).read_text())


def one(rows: list[dict], **where) -> dict:
    """The single row matching every key = value (fails loudly if the source changed shape)."""
    hit = [r for r in rows if all(r.get(k) == v for k, v in where.items())]
    if len(hit) != 1:
        raise ValueError(f"expected one row for {where}, found {len(hit)}")
    return hit[0]


def where_text(list_key: str, **where) -> str:
    return f"{list_key}[{', '.join(f'{k}={v}' for k, v in where.items())}]"


def est(value, lo=None, hi=None, **extra) -> dict:
    r = lambda v: None if v is None else round(float(v), 3)
    return {"value": r(value), "ci_low": r(lo), "ci_high": r(hi), **extra}


def same(e: dict) -> dict:
    """No corrected version exists: the three levels are identical (5.2 keeps these rows still)."""
    return {lvl: dict(e) for lvl in LEVELS}


def newcombe(p1, l1, u1, p2, l2, u2) -> tuple[float, float]:
    """95% CI of p1 − p2 from the two reported Wilson intervals (Newcombe 1998, method 10)."""
    d = p1 - p2
    return d - ((p1 - l1) ** 2 + (u2 - p2) ** 2) ** 0.5, d + ((u1 - p1) ** 2 + (p2 - l2) ** 2) ** 0.5


def rows() -> list[dict]:
    out = []

    # 2.1d — serve direction: does either direction pay more than chance? (gap beyond the shuffled-payoff gap)
    f = "ch2/mcp_minimax_units.json"
    w = dict(subset="all", serve_no=1, gender="all")
    g = one(load(f)["groups"], **w)
    out.append({"id": "choice_2_1d", "group": "choice", "label": "Serve direction: T vs Wide win-rate gap beyond chance",
                "unit": "pp", "source_fig": "2.1d", "source_file": f"Data/processed/{f}",
                "source_field": f"{where_text('groups', **w)}.gap_mean − gap_mean_null", "sample": "M",
                "estimates": same(est(100 * (g["gap_mean"] - g["gap_mean_null"]))), "no_correction": True,
                "biased_by_construction": False, "n": g["units"], "n_label": "server × court units",
                "source_values": {"gap_mean": g["gap_mean"], "gap_mean_null": g["gap_mean_null"]},
                "note": "no CI in the source: the test is the share of units with p < 0.05 (see 2.1d)"})

    # 1.1b — wide angles: hitter's points won, widest − straightest quintile of |angle|
    f = "ch1/he_angle_bins.json"
    rs = [r for r in load(f)["rows"] if r["gender"] == "all" and r["surface"] == "all"]
    hi_b, lo_b = one(rs, bin_index=4), one(rs, bin_index=0)
    d = hi_b["won_rate"] - lo_b["won_rate"]
    cl, ch = newcombe(hi_b["won_rate"], hi_b["won_ci_low"], hi_b["won_ci_high"], lo_b["won_rate"], lo_b["won_ci_low"], lo_b["won_ci_high"])
    out.append({"id": "choice_1_1b", "group": "choice", "label": "Widest vs straightest rally shots: hitter's points won",
                "unit": "pp", "source_fig": "1.1b", "source_file": f"Data/processed/{f}",
                "source_field": "rows[gender=all, surface=all, bin_index=4].won_rate − rows[…, bin_index=0].won_rate "
                                "(CI: Newcombe from won_ci_low/high)", "sample": "H",
                "estimates": same(est(100 * d, 100 * cl, 100 * ch)), "no_correction": True, "biased_by_construction": False,
                "n": hi_b["n"] + lo_b["n"], "n_label": "rally shots",
                "source_values": {"wide": hi_b["won_rate"], "straight": lo_b["won_rate"], "wide_bin": hi_b["bin"], "straight_bin": lo_b["bin"]}})

    # 2.2c — tactical diversity vs points won, ranks controlled (a correlation, not pp)
    f = "ch2/diversity_vs_winrate_summary.json"
    w = dict(view="rank_controlled", gender="all", surface="all")
    s = one(load(f)["stats"], **w)
    out.append({"id": "choice_2_2c", "group": "choice", "label": "Tactical diversity vs share of points won (ranks controlled)",
                "unit": "r", "source_fig": "2.2c", "source_file": f"Data/processed/{f}",
                "source_field": f"{where_text('stats', **w)}.r, r_ci_low, r_ci_high", "sample": "M",
                "estimates": same(est(s["r"], s["r_ci_low"], s["r_ci_high"])), "no_correction": True,
                "biased_by_construction": False, "n": s["n"], "n_label": "player-matches",
                "source_values": {"r": s["r"]}})

    # 2.1b — the serve: server's share of points won, all rally lengths, minus 50%
    f = "ch2/rally_win_by_role.json"
    cells = [c for c in load(f)["cells"] if c["gender"] == "all" and c["surface"] == "all"]
    won, n = sum(c["server_won"] for c in cells), sum(c["n"] for c in cells)
    lo, hi = wilson(won, n)
    out.append({"id": "structure_2_1b", "group": "structure", "label": "The serve: server's points won above 50%",
                "unit": "pp", "source_fig": "2.1b", "source_file": f"Data/processed/{f}",
                "source_field": "Σ cells[gender=all, surface=all].server_won / Σ n − 0.5 (Wilson CI)", "sample": "M",
                "estimates": same(est(100 * (won / n - 0.5), 100 * (lo - 0.5), 100 * (hi - 0.5))), "no_correction": True,
                "biased_by_construction": False, "n": n, "n_label": "points",
                "source_values": {"server_won": won, "points": n, "bins": [c["bin"] for c in cells]}})

    # 3.1a — skill: Top 10 vs outside the top 100, share of all points won
    f = "ch3/radar.json"
    g = one(load(f)["points_won_gap"], gender="all")
    out.append({"id": "skill_3_1a", "group": "skill", "label": "Skill: Top 10 vs outside the top 100, share of points won",
                "unit": "pp", "source_fig": "3.1a", "source_file": f"Data/processed/{f}",
                "source_field": "points_won_gap[gender=all].diff_pp, ci_low_pp, ci_high_pp", "sample": "M",
                "estimates": same(est(g["diff_pp"], g["ci_low_pp"], g["ci_high_pp"])), "no_correction": True,
                "biased_by_construction": False, "n": g["top10"]["n_player_matches"] + g["outside100"]["n_player_matches"],
                "n_label": "player-matches", "source_values": {"top10": g["top10"]["rate"], "outside100": g["outside100"]["rate"]}})

    # 4.2d — break points: server's points won, naive / same match / same score (the last is biased by construction)
    f = "ch4/he_bp_returner.json"
    res = load(f)["results"]
    base = dict(perspective="server", metric="won", gender="all")
    pick = {"naive": dict(comparison="bp", mode="naive"), "same_match": dict(comparison="bp", mode="paired"),
            "same_score": dict(comparison="score", mode="paired")}
    e = {}
    for lvl, w in pick.items():
        r = one(res, **base, **w)
        e[lvl] = est(100 * r["diff"], 100 * r["ci"][0], 100 * r["ci"][1], biased=lvl == "same_score",
                     n=r.get("n_units", r.get("n_b")))
    out.append({"id": "pressure_4_2d", "group": "pressure", "label": "Break points: server's points won vs other points",
                "unit": "pp", "source_fig": "4.2d", "source_file": f"Data/processed/{f}",
                "source_field": {lvl: f"{where_text('results', **base, **w)}.diff, ci" for lvl, w in pick.items()},
                "sample": "H", "estimates": e, "no_correction": False, "biased_by_construction": True,
                "n": e["same_match"]["n"], "n_label": "server × match units (same match)",
                "note": "same-score control is biased by construction (see 4.2d meta.score_paired_caveat); not drawn"})
    out += rows_52()
    return order(out)


ORDER = ["choice_1_1a", "choice_1_1b", "choice_2_1d", "choice_2_1e_m", "choice_2_1e_h", "choice_4_2", "choice_2_2c",
         "structure_2_1b", "structure_2_1b_11", "skill_3_1a", "note_3_1a_rho_m", "note_3_1a_rho_w",
         "pressure_4_2b", "pressure_4_2c", "note_4_2c_speed", "pressure_4_2d", "note_4_2d_depth"]
NOTE_FOR = {"choice_2_2c": None, "note_3_1a_rho_m": "skill_3_1a", "note_3_1a_rho_w": "skill_3_1a",
            "note_4_2c_speed": "pressure_4_2c", "note_4_2d_depth": "pressure_4_2d"}


def order(rs: list[dict]) -> list[dict]:
    """Fixed display order; adds the figure anchor and, for non-pp rows, which main row they annotate."""
    by = {r["id"]: r for r in rs}
    assert set(by) == set(ORDER), set(by) ^ set(ORDER)
    for r in rs:
        r["fig_anchor"] = f"#fig-{r['source_fig']}"
        r["axis"] = "note" if r["id"] in NOTE_FOR else "main"
        if r["id"] in NOTE_FOR:
            r["note_for"] = NOTE_FOR[r["id"]]
    return [by[i] for i in ORDER]


def carried(naive: dict, same_match: dict) -> dict:
    """A same-player version exists but no score control: the third level repeats the second."""
    return {"naive": naive, "same_match": same_match, "same_score": {**same_match, "carried": True}}


def rows_52() -> list[dict]:
    """Rows added for Figure 5.2 (same rules: read, never re-estimate)."""
    out = []

    # 1.1a — repeating a placement (zone definition): repeat − other
    f = "ch1/he_repeat_placement.json"
    ov = [r for r in load(f)["overall"] if r["definition"] == "zone" and r["gender"] == "all" and r["surface"] == "all"]
    rep, oth = one(ov, kind="repeat"), one(ov, kind="other")
    cl, ch = newcombe(rep["rate"], rep["ci_low"], rep["ci_high"], oth["rate"], oth["ci_low"], oth["ci_high"])
    out.append({"id": "choice_1_1a", "group": "choice", "label": "Same zone twice in a row: hitter's points won",
                "unit": "pp", "source_fig": "1.1a", "source_file": f"Data/processed/{f}",
                "source_field": "overall[definition=zone, gender=all, surface=all, kind=repeat].rate − […, kind=other].rate "
                                "(CI: Newcombe from ci_low/high)", "sample": "H",
                "estimates": same(est(100 * (rep["rate"] - oth["rate"]), 100 * cl, 100 * ch)), "no_correction": True,
                "biased_by_construction": False, "n": rep["n"] + oth["n"], "n_label": "shot pairs",
                "source_values": {"repeat": rep["rate"], "other": oth["rate"]}})

    # 2.1e — repeat vs switch the first-serve direction, MCP and Hawk-Eye
    for sample, f in (("M", "ch2/mcp_repeat_switch.json"), ("H", "ch2/he_repeat_switch.json")):
        e = one(load(f)["groups"], gender="all", subset="all")["effect"]
        out.append({"id": f"choice_2_1e_{sample.lower()}", "group": "choice",
                    "label": f"Repeat vs switch the first-serve direction ({'charted' if sample == 'M' else 'Hawk-Eye'})",
                    "unit": "pp", "source_fig": "2.1e", "source_file": f"Data/processed/{f}",
                    "source_field": {"naive": "groups[gender=all, subset=all].effect.win_repeat_pooled − win_switch_pooled",
                                     "same_match": "groups[gender=all, subset=all].effect.diff, ci"},
                    "sample": sample,
                    "estimates": carried(est(100 * (e["win_repeat_pooled"] - e["win_switch_pooled"])),
                                         est(100 * e["diff"], 100 * e["ci"][0], 100 * e["ci"][1])),
                    "no_correction": False, "biased_by_construction": False, "n": e["n_pairs"], "n_label": "serve pairs",
                    "level_note": "same player, same match = per server × match × court side; no score control",
                    "source_values": {"repeat": e["win_repeat_pooled"], "switch": e["win_switch_pooled"], "diff": e["diff"]}})

    # 4.2 — risk-taking under pressure: riskiest − safest fifth of players (risk_contrast, added for 5.2)
    f = "ch4/clutch_heatmap.json"
    rc = load(f)["risk_contrast"]
    out.append({"id": "choice_4_2", "group": "choice", "label": "Riskiest vs safest players: high-pressure points won",
                "unit": "pp", "source_fig": "4.2", "source_file": f"Data/processed/{f}",
                "source_field": {"naive": "risk_contrast.hp_win.diff, ci", "same_match": "risk_contrast.diff.diff, ci (vs own role-adjusted baseline)"},
                "sample": "M",
                "estimates": carried(est(100 * rc["hp_win"]["diff"], 100 * rc["hp_win"]["ci"][0], 100 * rc["hp_win"]["ci"][1]),
                                     est(100 * rc["diff"]["diff"], 100 * rc["diff"]["ci"][0], 100 * rc["diff"]["ci"][1])),
                "no_correction": False, "biased_by_construction": False, "n": rc["n_safe"] + rc["n_risky"], "n_label": "players",
                "level_note": "second level = each player against their own regular-point baseline (same player, across matches); no score control",
                "source_values": {"hp_win": rc["hp_win"]["diff"], "diff": rc["diff"]["diff"]}})

    # 2.1b — rallies of 11+ shots
    f = "ch2/rally_win_by_role.json"
    b = one(load(f)["balanced"], gender="all", surface="all", bin="11+")
    out.append({"id": "structure_2_1b_11", "group": "structure", "label": "Rallies of 11+ shots: server's points won above 50%",
                "unit": "pp", "source_fig": "2.1b", "source_file": f"Data/processed/{f}",
                "source_field": "balanced[gender=all, surface=all, bin=11+].server_rate, server_ci_low/high − 0.5", "sample": "M",
                "estimates": same(est(100 * (b["server_rate"] - 0.5), 100 * (b["server_ci_low"] - 0.5), 100 * (b["server_ci_high"] - 0.5))),
                "no_correction": True, "biased_by_construction": False, "n": b["n"], "n_label": "points",
                "source_values": {"server_rate": b["server_rate"]}})

    # 3.1a — rank vs composite index (not pp): note column
    f = "ch3/radar.json"
    for c in load(f)["rank_index_correlation"]:
        out.append({"id": f"note_3_1a_rho_{c['gender'].lower()}", "group": "skill",
                    "label": f"Composite index vs log rank ({'men' if c['gender'] == 'M' else 'women'})", "unit": "rho",
                    "source_fig": "3.1a", "source_file": f"Data/processed/{f}",
                    "source_field": f"rank_index_correlation[gender={c['gender']}].rho, rho_ci_low/high", "sample": "M",
                    "estimates": same(est(c["rho"], c["rho_ci_low"], c["rho_ci_high"])), "no_correction": True,
                    "biased_by_construction": False, "n": c["n"], "n_label": "player-matches"})

    # 4.2b — server's points won, break points vs other points: pooled / same player-match / same score
    f = "ch4/mcp_bp_decomp.json"
    d4b = load(f)
    w = one(d4b["levels_summary"], metric="won")
    lv = {"naive": "pooled", "same_match": "paired", "same_score": "score"}
    out.append({"id": "pressure_4_2b", "group": "pressure", "label": "Break points: server's points won (charted)",
                "unit": "pp", "source_fig": "4.2b", "source_file": f"Data/processed/{f}",
                "source_field": {l: f"levels_summary[metric=won].{k}.diff, diff_ci" for l, k in lv.items()}, "sample": "M",
                "estimates": {l: est(100 * w[k]["diff"], 100 * w[k]["diff_ci"][0], 100 * w[k]["diff_ci"][1]) for l, k in lv.items()},
                "no_correction": False, "biased_by_construction": False, "n": d4b["meta"]["service_points"], "n_label": "service points",
                "level_note": "same score = 30-40 / 40-AD against 30-30 / deuce"})

    # 4.2c — first serves in on break points (Hawk-Eye), and serve speed (note column)
    f = "ch4/he_serve_speed_pressure.json"
    d = load(f)
    fi = one(d["first_in"], gender="all")
    out.append({"id": "pressure_4_2c", "group": "pressure", "label": "Break points: first serves in (Hawk-Eye)",
                "unit": "pp", "source_fig": "4.2c", "source_file": f"Data/processed/{f}",
                "source_field": {"naive": "first_in[gender=all].he_rate_bp − he_rate_reg", "same_match": "first_in[gender=all].he_paired_diff, he_ci"},
                "sample": "H",
                "estimates": carried(est(100 * (fi["he_rate_bp"] - fi["he_rate_reg"])),
                                     est(100 * fi["he_paired_diff"], 100 * fi["he_ci"][0], 100 * fi["he_ci"][1])),
                "no_correction": False, "biased_by_construction": False, "n": fi["n_players"], "n_label": "players",
                "level_note": "second level = same player (across their matches); no score control"})
    sp = one(d["paired"], serve_no=1, set="all", gender="all")
    out.append({"id": "note_4_2c_speed", "group": "pressure", "label": "Break points: first-serve speed", "unit": "km/h",
                "source_fig": "4.2c", "source_file": f"Data/processed/{f}",
                "source_field": {"naive": "paired[serve_no=1, set=all, gender=all].pooled_median_bp − pooled_median_reg",
                                 "same_match": "paired[serve_no=1, set=all, gender=all].mean_diff, ci"}, "sample": "H",
                "estimates": carried(est(sp["pooled_median_bp"] - sp["pooled_median_reg"]), est(sp["mean_diff"], *sp["ci"])),
                "no_correction": False, "biased_by_construction": False, "n": sp["n_players"], "n_label": "players"})

    # 4.2d — return contact depth (note column; metres → cm)
    f = "ch4/he_bp_returner.json"
    res = load(f)["results"]
    base = dict(perspective="returner", metric="contact_depth", gender="all")
    pick = {"naive": dict(comparison="bp", mode="naive"), "same_match": dict(comparison="bp", mode="paired"),
            "same_score": dict(comparison="score", mode="paired")}
    e, n_units = {}, None
    for lvl, ww in pick.items():
        r = one(res, **base, **ww)
        e[lvl] = est(100 * r["diff"], 100 * r["ci"][0], 100 * r["ci"][1])
        n_units = n_units or r.get("n_units")
    out.append({"id": "note_4_2d_depth", "group": "pressure", "label": "Break points: returner's contact further behind the baseline",
                "unit": "cm", "source_fig": "4.2d", "source_file": f"Data/processed/{f}",
                "source_field": {l: f"{where_text('results', **base, **ww)}.diff × 100" for l, ww in pick.items()}, "sample": "H",
                "estimates": e, "no_correction": False, "biased_by_construction": False, "n": n_units, "n_label": "returner × match units (same match)"})
    return out


def board(ledger: list[dict]) -> dict:
    """Cumulative tilt per step of the 5.1 slider, from the same_match estimates."""
    v = {r["id"]: r["estimates"]["same_match"]["value"] for r in ledger}
    serve, skill, bp = v["structure_2_1b"], v["skill_3_1a"], v["pressure_4_2d"]
    steps = [
        {"key": "choices", "tick": "Choices", "serve_pp": 0.0, "skill_pp": 0.0, "rows": ["choice_2_1d", "choice_1_1b", "choice_2_2c"]},
        {"key": "serve", "tick": "+ The serve", "serve_pp": serve, "skill_pp": 0.0, "rows": ["structure_2_1b"]},
        {"key": "skill", "tick": "+ Skill", "serve_pp": serve, "skill_pp": skill, "rows": ["skill_3_1a"]},
        {"key": "break_points", "tick": "+ Break points", "serve_pp": round(serve + bp, 3), "skill_pp": skill, "rows": ["pressure_4_2d"]},
    ]
    for s in steps:
        s["serve_deg"] = round(s["serve_pp"] * DEG_PER_PP, 3)
        s["skill_deg"] = round(s["skill_pp"] * DEG_PER_PP, 3)
    return {"deg_per_pp": DEG_PER_PP, "axes": {
        "serve": "front–back: + slopes down toward the server (2.1b), break points tilt it back (4.2d, same match)",
        "skill": "left–right: + slopes down toward the stronger player (3.1a)"}, "steps": steps}


def check(ledger: list[dict], b: dict) -> list[str]:
    """Re-derive each value from the recorded source values / source rows; returns problems (empty = consistent)."""
    bad = []
    by = {r["id"]: r for r in ledger}
    sv = by["choice_2_1d"]["source_values"]
    if abs(by["choice_2_1d"]["estimates"]["naive"]["value"] - 100 * (sv["gap_mean"] - sv["gap_mean_null"])) > 1e-3:
        bad.append("2.1d")
    sv = by["choice_1_1b"]["source_values"]
    if abs(by["choice_1_1b"]["estimates"]["naive"]["value"] - 100 * (sv["wide"] - sv["straight"])) > 1e-3:
        bad.append("1.1b")
    sv = by["structure_2_1b"]["source_values"]
    if abs(by["structure_2_1b"]["estimates"]["naive"]["value"] - 100 * (sv["server_won"] / sv["points"] - 0.5)) > 1e-3:
        bad.append("2.1b")
    sv = by["skill_3_1a"]["source_values"]
    if abs(by["skill_3_1a"]["estimates"]["naive"]["value"] - 100 * (sv["top10"] - sv["outside100"])) > 0.02:
        bad.append("3.1a")
    for r in ledger:
        for lvl, e in r["estimates"].items():
            if e["ci_low"] is not None and not e["ci_low"] <= e["value"] <= e["ci_high"]:
                bad.append(f"{r['id']} {lvl}: CI does not bracket the estimate")
    for s in b["steps"]:
        for ax in ("serve", "skill"):
            if abs(s[f"{ax}_deg"] - s[f"{ax}_pp"] * b["deg_per_pp"]) > 1e-2:
                bad.append(f"angle {s['key']} {ax}")
    return bad


# ---------- 5.3: the final, and the principles table ----------

RAW_MCP = ROOT / "Data" / "raw" / "mcp"
METHOD_WORD = {"ace": "ace", "serve_winner": "serve not returned", "winner": "winner", "forced_error": "forced error",
               "unforced_error": "unforced error", "double_fault": "double fault", "not_coded": "not coded"}


def is_break_point(p: dict) -> bool:
    """4.1b rule: returner at 40 or AD, outside tiebreaks. MCP `points_before` is server first."""
    if p["tiebreak"]:
        return False
    srv, ret = p["points_before"].split("-")
    return (ret == "40" and srv in ("0", "15", "30")) or (srv == "40" and ret == "AD")


def final_block() -> dict:
    """Break points and the 10 highest-leverage points of the 2025 Roland Garros final (intro_winprob.json)."""
    w = load("intro/intro_winprob.json")
    pts, players = w["points"], w["summary"]["players"]
    bps = [p for p in pts if is_break_point(p)]
    per = {}
    for pl in players:
        mine = [p for p in bps if p["server"] == pl]
        saved = sum(p["winner"] == pl for p in mine)
        per[pl] = {"served": len(mine), "saved": saved, "server_won_rate": round(saved / len(mine), 4) if mine else None}
    top = sorted(pts, key=lambda p: -p["lev_match"])[:10]
    coded = [p for p in top if p["rally"] is not None]
    within3 = sum(p["rally"] <= 3 for p in coded)
    sets = sorted({p["set"] for p in top})
    sentence = (f"{within3} of the 10 biggest points ended within 3 shots"
                + (f" ({10 - len(coded)} not coded)" if len(coded) < 10 else "")
                + (f"; all {len(top)} came in set {sets[0]}" if len(sets) == 1 else "") + ".")
    return {"source_file": "Data/processed/intro/intro_winprob.json", "match_id": w["meta"]["match_id"],
            "break_point_rule": "returner at 40 or AD outside tiebreaks (as 4.1b); points_before is server first",
            "break_points": [{"n": p["n"], "server": p["server"], "saved": p["winner"] == p["server"], "set": p["set"],
                              "games_before": p["games_before"], "points_before": p["points_before"]} for p in bps],
            "by_server": per,
            "top10": [{"rank": i + 1, "n": p["n"], "set": p["set"], "server": p["server"], "winner": p["winner"],
                       "rally": p["rally"], "method": p["method"], "method_label": METHOD_WORD.get(p["method"], p["method"]),
                       "lev": round(p["lev_match"], 4), "games_before": p["games_before"], "points_before": p["points_before"],
                       "tiebreak": p["tiebreak"]} for i, p in enumerate(top)],
            "top10_within3": within3, "top10_coded": len(coded), "summary_sentence": sentence}


def final_checks(fb: dict) -> list[str]:
    """Break points vs MCP Overview (bk_pts, bp_saved) per player; top 10 vs intro summary.top20."""
    import pandas as pd
    bad = []
    ov = pd.read_csv(RAW_MCP / "charting-m-stats-Overview.csv")
    ov = ov.loc[(ov["match_id"] == fb["match_id"]) & (ov["set"] == "Total")].set_index("player")
    for pl, v in fb["by_server"].items():
        if (v["served"], v["saved"]) != (int(ov.loc[pl, "bk_pts"]), int(ov.loc[pl, "bp_saved"])):
            bad.append(f"break points {pl}: derived {v['served']}/{v['saved']} vs Overview {ov.loc[pl, 'bk_pts']}/{ov.loc[pl, 'bp_saved']}")
    top20 = [t["n"] for t in load("intro/intro_winprob.json")["summary"]["top20"][:10]]
    if [t["n"] for t in fb["top10"]] != top20:
        bad.append("top 10 differs from intro summary.top20")
    return bad


# Principles: wording here (edit freely); confidence is computed by the rule in `confidence`.
PRINCIPLES = [
    {"principle": "The serve is the biggest edge on the board: build it and protect it.",
     "evidence": ["structure_2_1b", "structure_2_1b_11"], "claim": "positive"},
    {"principle": "Win with skill, not tricks: better players simply win more points.",
     "evidence": ["skill_3_1a"], "claim": "positive", "cap": "Medium",
     "cap_reason": "descriptive: top-10 players and players outside the top 100 face different opponents"},
    {"principle": "Don't hunt for a magic placement: repeating a zone or going wider gives no edge.",
     "evidence": ["choice_1_1a", "choice_1_1b"], "claim": "null"},
    {"principle": "Mix the serve freely: being predictable does not cost the server.",
     "evidence": ["choice_2_1d", "choice_2_1e_m", "choice_2_1e_h"], "claim": "null"},
    {"principle": "Variety is not a weapon by itself.", "evidence": ["choice_2_2c"], "claim": "null"},
    {"principle": "Under pressure, neither playing safe nor taking risks is clearly rewarded.",
     "evidence": ["choice_4_2"], "claim": "null"},
    {"principle": "On break points the server loses only a little; most of the raw gap is who is serving.",
     "evidence": ["pressure_4_2b", "pressure_4_2d"], "claim": "negative"},
    {"principle": "Serve as usual on break points: first serves go in as often.",
     "evidence": ["pressure_4_2c"], "claim": "null"},
]
NULL_BAND = {"pp": 2.0, "r": 0.1}
RANK = {"Low": 0, "Medium": 1, "High": 2}


def confidence(p: dict, by: dict) -> tuple[str, str]:
    """Rule (same player, same match level):
    positive/negative — every evidence CI excludes 0 in that direction → High; some → Medium; none → Low.
    null (|effect| < 2 pp, or |r| < 0.1) — every CI inside the band → High; every point inside but a CI crosses the
    band or is missing → Medium; a point outside → Low. A `cap` lowers the result (reason given)."""
    es = [(by[i]["estimates"]["same_match"], by[i]["unit"]) for i in p["evidence"]]
    if p["claim"] in ("positive", "negative"):
        sgn = 1 if p["claim"] == "positive" else -1
        ok = [e["ci_low"] is not None and (sgn * e["ci_low"] > 0 if sgn > 0 else e["ci_high"] < 0) for e, _ in es]
        level = "High" if all(ok) else "Medium" if any(ok) else "Low"
        reason = f"{sum(ok)} of {len(ok)} evidence intervals exclude 0 in the stated direction"
    else:
        inside_pt = [abs(e["value"]) < NULL_BAND[u] for e, u in es]
        inside_ci = [e["ci_low"] is not None and -NULL_BAND[u] < e["ci_low"] and e["ci_high"] < NULL_BAND[u] for e, u in es]
        level = "High" if all(inside_ci) else "Medium" if all(inside_pt) else "Low"
        band = " / ".join(sorted({f"±{NULL_BAND[u]:g} {u}" for _, u in es}))
        reason = f"{sum(inside_ci)} of {len(es)} intervals inside {band}; {sum(inside_pt)} of {len(es)} estimates inside"
    if p.get("cap") and RANK[level] > RANK[p["cap"]]:
        level, reason = p["cap"], f"{reason}; capped: {p['cap_reason']}"
    return level, reason


def principles(ledger: list[dict]) -> list[dict]:
    by = {r["id"]: r for r in ledger}
    out = []
    for p in PRINCIPLES:
        level, reason = confidence(p, by)
        figs = list(dict.fromkeys(by[i]["source_fig"] for i in p["evidence"]))
        out.append({"principle": p["principle"], "evidence": p["evidence"], "figures": figs,
                    "anchors": [f"#fig-{f}" for f in figs], "claim": p["claim"], "confidence": level, "reason": reason})
    return out


def summary_check(ledger: list[dict]) -> list[dict]:
    """tablecontent check: is each level's value (rounded to 1 decimal) mentioned in the source file's summary text?

    'mentioned' / 'not mentioned' only: summaries are prose and many quote other cuts, so absence is not an error.
    """
    out = []
    for r in ledger:
        text = json.dumps(load(r["source_file"].replace("Data/processed/", "")).get("summary", ""), ensure_ascii=False)
        text = text.replace("−", "-")
        for lvl in LEVELS:
            e = r["estimates"][lvl]
            if e.get("carried") or e["value"] is None or (lvl != "naive" and e == r["estimates"]["naive"]):
                continue
            v = e["value"]
            tokens = {f"{abs(v):.1f}", f"{abs(v):.2f}"} if r["unit"] in ("r", "rho") else {f"{abs(v):.1f}"}
            if r["unit"] in ("cm", "km/h"):
                tokens.add(f"{abs(v):.0f} {r['unit']}")   # summaries quote these as whole numbers
            out.append({"id": r["id"], "level": lvl, "value": v,
                        "status": "mentioned" if any(t in text for t in tokens) else "not mentioned"})
    return out


def doc_md(data: dict) -> str:
    rws = "\n".join(
        f"| {r['id']} | {r['source_fig']} | {r['sample']} | {r['label']} | "
        + " / ".join("—" if r["estimates"][l]["value"] is None else f"{r['estimates'][l]['value']:+.2f}" for l in LEVELS)
        + f" {r['unit']} | `{r['source_file'].split('/')[-1]}` |" for r in data["rows"])
    steps = "\n".join(f"| {s['tick']} | {s['serve_pp']:+.2f} pp → {s['serve_deg']:+.1f}° | {s['skill_pp']:+.2f} pp → {s['skill_deg']:+.1f}° |"
                      for s in data["board"]["steps"])
    return f"""# conclusion_ledger.json

Data for **Chapter 5**: Figure **5.1 — The tilted chessboard** (`board`), Figure **5.2 — The chessboard ledger** (`rows`)
and Figure **5.3 — Back to the final** (`final`, `principles`). Generated by `src/ch5_ledger.py`
(log: `Data/interim/logs/ch5_ledger.log`; tests: `tests/test_ch5_ledger.py`).

## What this file is
A ledger of the study's headline estimates, each read from a chapter's processed JSON — **nothing is re-estimated**.
The only arithmetic: sums of reported counts (2.1b), differences of reported rates (1.1b, 2.1d), and a Newcombe
interval built from the two reported Wilson intervals (1.1b). Samples: **M** = MCP-charted Grand Slams and Tour Finals
2024–2025 (in charted matches: volunteer-annotated, skewed to popular players); **H** = Hawk-Eye, Australian Open and
Roland Garros singles 2019–2021.

## Rows (naive / same player, same match / same score)
| id | fig | sample | label | estimates | source |
|---|---|---|---|---|---|
{rws}

- Rows with no corrected version carry the same estimate at all three levels and `no_correction: true`.
- 4.2d same score (+4.5 pp) is **biased by construction** (`biased: true`): a match qualifies by reaching 30-40 / AD-out
  often, which follows lost 30-30 / deuce points. It is stored for completeness and not drawn.

## Board (5.1)
Angle = pp × `deg_per_pp` = {data['board']['deg_per_pp']}° per pp (schematic, not a measurement). Two axes, cumulative:
serve axis (front–back, + = down toward the server), skill axis (left–right, + = down toward the stronger player).

| step | serve axis | skill axis |
|---|---|---|
{steps}

## Final (5.3)
`final`: break points of the 2025 Roland Garros final derived from `intro_winprob.json` (returner at 40 or AD outside
tiebreaks, as 4.1b) and checked against MCP Overview `bk_pts` / `bp_saved` per player; `by_server` {{served, saved,
server_won_rate}}; `top10` = the 10 highest-leverage points (this-match model input; same order as the intro's
`summary.top20`), with server, winner, rally, method; `summary_sentence` generated from them.

## Principles (5.3)
`principles[]`: principle (wording in `src/ch5_ledger.py`, PRINCIPLES), evidence (row ids), figures, anchors, claim
(positive / negative / null), confidence, reason. Confidence is computed, not hand-set, at the same player, same match
level: directional claims — High if every evidence CI excludes 0 in the stated direction, Medium if some do, Low if none;
"no edge" claims (|effect| < 2 pp, |r| < 0.1) — High if every CI is inside the band, Medium if every estimate is inside
but an interval crosses the band or is missing, Low otherwise. A cap (3.1a: descriptive) can lower the level.

## Fields
- `summary` (sentence), `meta` (definitions, `checks` = consistency problems, empty when every value re-derives),
  `facets` (group, sample, unit).
- `rows[]` (display order): id, group (choice / structure / skill / pressure), axis (main = pp axis of 5.2; note = the
  right-hand note column), note_for (main row a note belongs to), fig_anchor (`#fig-…`), level_note, label, unit (pp, r,
  rho, km/h, cm), source_fig, source_file,
  source_field (string, or one per level), sample (H/M), estimates.{{naive, same_match, same_score}}.{{value, ci_low,
  ci_high[, biased, carried, n]}}, no_correction, biased_by_construction, n, n_label, source_values (raw numbers used), note.
  `carried: true` = no score control exists, the second level is repeated; `biased: true` = not drawn.
- `meta.summary_check[]`: each distinct level value and whether it appears (rounded to 1 decimal) in the source file's
  summary text — "not mentioned" is not an error (summaries quote other cuts).
- `board`: deg_per_pp, axes (text), steps[] {{key, tick, serve_pp, skill_pp, serve_deg, skill_deg, rows}}.

## Caveats
The board is a metaphor: angles are proportional to percentage-point effects from different samples (H and M) and
different units of analysis. The 3.1a gap compares players who face different opponents; it is descriptive.
Licence CC BY-NC-SA 4.0 — Jeff Sackmann / Tennis Abstract (Match Charting Project); Hawk-Eye via seracio/hawkeye.
"""


def main() -> int:
    ledger = rows()
    b = board(ledger)
    fb = final_block()
    problems = check(ledger, b) + final_checks(fb)
    by = {r["id"]: r for r in ledger}
    v = lambda i, lvl="same_match": by[i]["estimates"][lvl]["value"]
    summary = (f"Tactical choices showed no edge ({v('choice_2_1d'):+.1f} pp for serve direction, {v('choice_1_1b'):+.1f} pp for wide angles, "
               f"r = {v('choice_2_2c'):+.2f} for variety); the serve tilts the board ({v('structure_2_1b'):+.1f} pp for the server), "
               f"skill tilts it ({v('skill_3_1a'):+.1f} pp, top 10 vs outside the top 100), and on break points the server gives back "
               f"{-v('pressure_4_2d'):.1f} pp within the same match.")
    data = {"summary": summary,
            "meta": {"generated_by": "src/ch5_ledger.py", "levels": {"naive": "pooled", "same_match": "same player, same match",
                                                                      "same_score": "same score (30-40 / AD-out vs 30-30 / deuce)"},
                     "samples": {"M": "MCP-charted Grand Slams and Tour Finals, 2024–2025", "H": "Hawk-Eye, AO and RG singles, 2019–2021"},
                     "checks": problems, "summary_check": summary_check(ledger)},
            "facets": {"group": sorted({r["group"] for r in ledger}), "sample": ["H", "M"], "unit": sorted({r["unit"] for r in ledger})},
            "rows": ledger, "board": b, "final": fb, "principles": principles(ledger)}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    OUT.with_suffix(".md").write_text(doc_md(data))

    print("=== Chapter 5 ledger verification report ===")
    for r in ledger:
        e = r["estimates"]
        print(f"  {r['id']:<15} {r['source_fig']:<5} {r['sample']}  " + "  ".join(
            f"{l}={e[l]['value']:+.3f} [{e[l]['ci_low']}, {e[l]['ci_high']}]" for l in LEVELS) + f" {r['unit']}  n={r['n'] if r['n'] is None else format(r['n'], ',')}")
    for s in b["steps"]:
        print(f"  step {s['tick']:<15} serve {s['serve_pp']:+.2f} pp = {s['serve_deg']:+.2f}°   skill {s['skill_pp']:+.2f} pp = {s['skill_deg']:+.2f}°")
    print(f"final: break points {sum(v['served'] for v in fb['by_server'].values())} "
          f"({ {k.split()[-1]: (v['served'], v['saved']) for k, v in fb['by_server'].items()} } served, saved; checked against MCP Overview); "
          f"top 10: {[t['n'] for t in fb['top10']]}; {fb['summary_sentence']}")
    for p in data["principles"]:
        print(f"  [{p['confidence']:<6}] {p['principle']}  ({', '.join(p['figures'])}; {p['reason']})")
    print(f"consistency problems: {problems or 'none'}")
    sc = data["meta"]["summary_check"]
    print(f"values mentioned in the source summary text: {sum(x['status'] == 'mentioned' for x in sc)} of {len(sc)}; "
          f"not mentioned: {[(x['id'], x['level'], x['value']) for x in sc if x['status'] != 'mentioned']}")
    print(f"summary: {summary}")
    print(f"{OUT} ({OUT.stat().st_size / 1024:.0f} KB) + .md")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
