"""Tests for 4.2b (src/ch4_bp_decomp.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_bp_decomp import KEYS, metric_parts, ratio_ci, resample_counts, score_control_label, split_level  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "mcp_bp_decomp.json"


def test_metric_parts_ace():
    p = metric_parts("ace", 1, True, True)
    assert p["first_in"] == (1, 1) and p["first_won"] == (1, 1) and p["second_won"] == (0, 0)
    assert p["serve_winners"] == (1, 1) and p["w_per_u"] == (1, 0) and p["within3"] == (1, 1)


def test_metric_parts_forced_return_error_is_a_serve_winner():
    assert metric_parts("forced", 1, True, True)["serve_winners"] == (1, 1)
    assert metric_parts("forced", 5, True, True)["serve_winners"] == (0, 1)


def test_metric_parts_double_fault():
    p = metric_parts("double_fault", 0, False, False)
    assert p["double_faults"] == (1, 1) and p["second_won"] == (0, 1) and p["first_in"] == (0, 1)
    assert p["w_per_u"] == (0, 0)  # a double fault is not an unforced error (as 4.1b)


def test_metric_parts_second_serve_point_won_by_server_error_of_returner():
    p = metric_parts("unforced", 4, False, True)
    assert p["second_won"] == (1, 1) and p["rally"] == (4.0, 1) and p["within3"] == (0, 1)


@pytest.mark.parametrize("pts,tb,label", [("30-30", False, "comparison"), ("40-40", False, "comparison"),
                                          ("30-40", False, "bp"), ("40-AD", False, "bp"), ("0-40", False, None),
                                          ("3-3", True, None), ("30-40", True, None)])
def test_score_control(pts, tb, label):
    assert score_control_label(pts, tb) == label


def test_same_games_keeps_only_games_with_a_break_point():
    d = pd.DataFrame({"game": ["g1", "g1", "g2", "g2"], "bp": [False, True, False, False], "score_ctrl": [None] * 4})
    a, b = split_level(d, "same_games")
    assert set(a["game"]) == {"g1"} and len(b) == 1


def test_cluster_bootstrap():
    rng = np.random.default_rng(42)
    C = resample_counts(4, rng)
    assert C.shape == (1000, 4) and (C.sum(axis=1) == 4).all()
    num, den = np.array([3.0, 5, 4, 6]), np.array([10.0, 10, 10, 10])
    lo, hi = ratio_ci(C, num, den)
    assert lo <= num.sum() / den.sum() <= hi
    lo, hi = ratio_ci(C, np.full(4, 5.0), np.full(4, 10.0))   # identical matches -> no spread
    assert lo == pytest.approx(0.5) and hi == pytest.approx(0.5)


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_bp_decomp.py first")
def test_output_file():
    d = json.loads(OUT.read_text())
    assert d["meta"]["checks"]["bp_points_parsed_4_1b"] == 10611   # same as 4.1b's point-by-point count
    cells = pd.DataFrame(d["cells"])
    assert len(cells) == 3 * 5 * 4 * len(KEYS)
    for c in d["cells"]:
        lo, hi = c["diff_ci"]
        if c["diff"] is not None and lo is not None:
            assert lo - 1e-9 <= c["diff"] <= hi + 1e-9 or c["level"] == "paired" and c["metric"] != "w_per_u"
    assert {r["metric"] for r in d["levels_summary"]} == set(KEYS)


# ---------- headline sentence (summary field; mirrored by takeawayFor in the chart) ----------

from ch4_bp_decomp import summary_sentence  # noqa: E402


def _cells(score, paired, pooled, units=100):
    base = {"metric": "won", "gender": "all", "tier": "all"}
    return [{**base, "level": "score", "bp": 0.6, "diff": score}, {**base, "level": "paired", "diff": paired, "n_units": units},
            {**base, "level": "pooled", "diff": pooled}]


def test_headline_mostly_partly_and_direction():
    s = summary_sentence(_cells(-0.027, -0.010, -0.035))
    assert s.startswith("Controlling for score") and "2.7 pp fewer" in s and "mostly selection" in s
    assert "partly selection" in summary_sentence(_cells(-0.02, -0.025, -0.03))
    assert "more than at 30-30" in summary_sentence(_cells(0.02, 0.01, 0.03))


def test_headline_too_few_player_matches_gives_no_number():
    s = summary_sentence(_cells(-0.027, -0.010, -0.035, units=12))
    assert "too few player-matches" in s and "−1.0 pp" not in s


def test_headline_small_raw_gap():
    assert "raw gap is small" in summary_sentence(_cells(0.026, 0.009, -0.001))
