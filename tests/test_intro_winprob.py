"""Tests for the intro win-probability model (src/intro_winprob.py)."""
from pathlib import Path
import itertools
import json
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from intro_winprob import Model, next_state, simulate, state_from_row  # noqa: E402

OUT = ROOT / "Data" / "processed" / "intro" / "intro_winprob.json"
START = {"sets_s": 0, "sets_a": 0, "games_s": 0, "games_a": 0, "pts_s": 0, "pts_a": 0, "server": "S", "tb": False, "tb_first": None}


def brute_game(p: float) -> float:
    """P(server wins a game) by enumerating point sequences up to deuce, then the deuce formula."""
    win = 0.0
    for k in range(3):                       # server wins 4-0, 4-1, 4-2
        from math import comb
        win += comb(3 + k, k) * p ** 4 * (1 - p) ** k
    q = 1 - p
    reach_deuce = 20 * p ** 3 * q ** 3
    return win + reach_deuce * p * p / (p * p + q * q)


@pytest.mark.parametrize("p", [0.5, 0.6, 0.7])
def test_game_closed_form(p):
    assert Model(p, p).game(p, 0, 0) == pytest.approx(brute_game(p))


def test_half_half_is_fair():
    m = Model(0.5, 0.5)
    assert m.tb(0, 0, "S", 7) == pytest.approx(0.5) and m.prob(START) == pytest.approx(0.5)


def test_symmetry_equal_serve():
    m = Model(0.62, 0.62)
    assert m.prob(START) + m.prob({**START, "server": "A"}) == pytest.approx(1.0)


def test_decided_states():
    m = Model(0.6, 0.6)
    assert m.prob({**START, "sets_s": 3}) == 1.0 and m.prob({**START, "sets_a": 3}) == 0.0


def test_tiebreak_serve_order():
    m = Model(0.6, 0.6)
    assert [m.tb_server("S", n) for n in range(7)] == ["S", "A", "A", "S", "S", "A", "A"]


def test_transitions():
    m = Model(0.6, 0.6)
    st = {**START, "pts_s": 4, "pts_a": 3}                       # AD-in for S serving
    back = next_state(st, "A", m)
    assert (back["pts_s"], back["pts_a"]) == (3, 3)                # back to deuce
    st = {**START, "games_s": 5, "games_a": 6, "pts_s": 3, "pts_a": 0}
    tb = next_state(st, "S", m)
    assert tb["tb"] and tb["tb_first"] == "A" and tb["server"] == "A"   # 6-6: the next game's server opens the tiebreak
    st = {**START, "sets_s": 1, "games_s": 6, "games_a": 6, "pts_s": 6, "pts_a": 5, "tb": True, "tb_first": "S", "server": "A"}
    out = next_state(st, "S", m)
    assert out["sets_s"] == 2 and not out["tb"] and out["server"] == "A"   # 7-point tiebreak won; the other player opens
    st = {**START, "sets_s": 2, "sets_a": 2, "games_s": 6, "games_a": 6, "pts_s": 6, "pts_a": 5, "tb": True, "tb_first": "S", "server": "A"}
    assert next_state(st, "S", m)["tb"]                           # final set goes to 10


def test_monte_carlo_agrees():
    m = Model(0.62, 0.6)
    pre = 0.5 * (m.prob(START) + m.prob({**START, "server": "A"}))
    assert simulate(m, 4000, 42) == pytest.approx(pre, abs=0.03)


def test_state_from_row_ad():
    row = {"server": "X", "points_before": "40-AD", "tiebreak": False, "sets_before": {"X": 0, "Y": 0}, "games_before": {"X": 1, "Y": 1}}
    st = state_from_row(row, "X", "Y")
    assert (st["pts_s"], st["pts_a"]) == (3, 4)


@pytest.mark.skipif(not OUT.exists(), reason="run src/intro_winprob.py first")
def test_output_file():
    d = json.loads(OUT.read_text())
    ck = d["meta"]["checks"]
    assert ck["transition_mismatches"] == [] and ck["score_derived_equals_official"]
    assert all(a == b for a, b in ck["points_won_vs_overview"].values())
    assert all(v == 0 for v in ck["p_at_385"].values())
    assert len(d["prob"]["match"]) == 386 and len(d["points"]) == 385
    for v in ck["monte_carlo"].values():
        if v["n"] >= 100000:
            assert v["abs_diff_pp"] <= 1.0
    for p in d["points"]:
        assert -1e-9 <= p["lev_match"] <= 1


def test_doc_written():
    md = OUT.with_suffix(".md")
    assert md.exists() and "## Fields" in md.read_text()
