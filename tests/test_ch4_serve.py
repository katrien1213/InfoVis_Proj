"""Tests for 4.1a score logic (src/ch4_serve_pressure.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_serve_pressure import label_contexts, normalise_bounce, wins_game, wins_set  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "he_serve_slope.json"


def point(a, b, gs, gr, ss, sr, tb=0, set_num=1):
    """Server is player1 ('S'); scores before the point."""
    return {"server_id": "S", "player1": "S", "server_score": a, "returner_score": b, "p1_cum_games": gs,
            "p2_cum_games": gr, "p1_cum_sets": ss, "p2_cum_sets": sr, "is_tiebreak": tb, "set_num": set_num,
            "break_point": False, "tiebreak": tb == 1}


def ctx(rows, best_of=3, ao=False):
    return label_contexts(pd.DataFrame(rows), best_of, ao)


def test_game_and_set_rules():
    a, b, tb, t = np.array([3, 2, 3]), np.array([2, 3, 3]), np.array([False] * 3), np.array([7] * 3)
    assert wins_game(a, b, tb, t).tolist() == [True, False, False]          # 40-30 / 30-40 / deuce
    assert wins_set(np.array([True]), np.array([5.0]), np.array([4.0]), np.array([False])).tolist() == [True]
    assert wins_set(np.array([True]), np.array([5.0]), np.array([5.0]), np.array([False])).tolist() == [False]


def test_set_point_both_sides_and_match_point():
    rows = [point(3, 1, 5, 4, 0, 0),          # 40-15 at 5-4: server set point
            point(1, 3, 4, 5, 0, 0),          # 15-40 at 4-5: returner set point (also a break point)
            point(3, 1, 5, 4, 1, 0),          # same, server already one set up in best of 3: match point
            point(0, 0, 5, 4, 0, 0)]          # 0-0: not yet
    c = ctx(rows)
    assert c["set_point"].tolist() == [1, 1, 1, 0]
    assert c["match_point"].tolist() == [0, 0, 1, 0]
    assert c["bp_from_score"].tolist() == [False, True, False, False]


def test_tiebreaks_and_ao_final_set():
    rows = [point(6, 5, 6, 6, 0, 0, tb=1),                # 6-5 in a tiebreak: set point
            point(6, 5, 6, 6, 1, 1, tb=1, set_num=3),     # AO final set 10-point tiebreak: 6-5 is not yet
            point(9, 5, 6, 6, 1, 1, tb=1, set_num=3)]     # 9-5: match point
    c = ctx(rows, best_of=3, ao=True)
    assert c["set_point"].tolist() == [1, 0, 1]
    assert c["match_point"].tolist() == [0, 0, 1]


def test_advantage_final_set_needs_two_games():
    c = ctx([point(3, 0, 6, 6, 1, 1, set_num=3), point(3, 0, 7, 6, 1, 1, set_num=3)], best_of=3, ao=False)
    assert c["set_point"].tolist() == [0, 1]


def test_mirroring_puts_both_boxes_on_one_side():
    f = pd.DataFrame({"x_ball_serve_impact": [-11.5, 11.5], "x_serve_bounce": [5.0, -5.0],
                      "y_serve_bounce": [2.0, 2.0], "court_side": ["DeuceCourt", "AdCourt"]})
    n = normalise_bounce(f)
    assert (n["bx"] > 0).all() and n["by"].tolist() == [2.0, 2.0]


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_serve_pressure.py first")
def test_output_checks():
    d = json.loads(OUT.read_text())
    assert d["meta"]["checks"]["bp_rows_all_serves"] == 18464
    assert d["meta"]["checks"]["bp_flag_agrees_with_score"] > 0.99
    for a in d["aggregates"]:
        if a["n"]:
            assert sum(a[k]["share"] for k in d["directions"]) == pytest.approx(1, abs=2e-3)
