"""Tests for the 4.2c supplement (src/ch4_bp_serve_outcomes.py)."""
from pathlib import Path
import json
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_bp_serve_outcomes import classify, paired_rates, score_control  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "he_bp_serve_outcomes.json"


@pytest.mark.parametrize("fault,ace,rl,end,won,expected", [
    (0, 1, 1, "Ace", True, (True, 1, 1)),
    (0, 0, 1, "Winner", True, (True, 0, 1)),               # serve winner
    (0, 0, 1, "Forced Error", True, (True, 0, 1)),         # forced return error
    (0, 0, 1, "Unforced Error", True, (True, 0, 1)),       # unforced return error
    (0, 0, 2, "Forced Error", True, (True, 0, 0)),         # the return landed: not unreturned
    (0, 0, 3, "Winner", True, (True, 0, 0)),
    (1, 0, 0, "Faulty Serve", False, (True, 0, 0)),        # fault: neither
    (0, 0, -1, "Unforced Error", True, (False, 0, 0)),     # unidentifiable
])
def test_classify(fault, ace, rl, end, won, expected):
    c = classify(fault, ace, rl, end, won)
    assert (c["ok"], c["ace"], c["unret"]) == expected


@pytest.mark.parametrize("s,r,tb,label", [(2, 2, False, "comparison"), (3, 3, False, "comparison"), (5, 5, False, "comparison"),
                                           (2, 3, False, "bp"), (4, 5, False, "bp"), (3, 4, False, "bp"),
                                           (4, 3, False, None), (0, 3, False, None), (2, 3, True, None)])
def test_score_control(s, r, tb, label):
    assert score_control(s, r, tb) == label


def test_paired_rates():
    df = pd.DataFrame({"server": ["a"] * 6 + ["b"] * 3, "bp": [False] * 3 + [True] * 3 + [False, True, True],
                       "ace": [1, 0, 0, 1, 0, 0, 0, 1, 0]})
    pr = paired_rates(df, "bp", "ace", 3).set_index("server")
    assert list(pr.index) == ["a"] and pr.loc["a", "diff"] == pytest.approx(0.0)


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_bp_serve_outcomes.py first")
def test_output_file():
    d = json.loads(OUT.read_text())
    ck = d["meta"]["checks"]
    assert ck["bp_first_in_with_direction_4_2c"] == 8225       # same as 4.1a / 4.2c
    assert all(ck["ace_rate_in_expected_range"].values())
    for r in d["paired"] + d["score"]:
        if r["n_players"] > 1:
            assert r["ci"][0] <= r["mean_diff"] <= r["ci"][1]
    assert d["mcp"]["all"]["ace"] is None and d["mcp"]["all"]["unret"]["paired"] is not None
    assert d["meta"]["interpretation"]["verdict"] in d["summary"]
