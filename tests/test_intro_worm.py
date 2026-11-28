"""Tests for the intro worm (src/intro_worm.py)."""
from pathlib import Path
import json
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from intro_worm import method_of, running_diff, wins_match_if_won  # noqa: E402

OUT = ROOT / "Data" / "processed" / "intro" / "intro_worm.json"


def test_running_diff():
    assert running_diff(["A", "A", "B", "A"], "A") == [1, 2, 1, 2]


@pytest.mark.parametrize("args,expected", [
    ((2, 1, 5, 3, "40", "0", 5), True),       # two sets up, serving at 5-3 40-0
    ((2, 1, 5, 3, "0", "40", 5), False),      # receiving at 0-40: the opponent's game point, not a match point
    ((1, 1, 5, 3, "40", "0", 5), False),      # only one set up
    ((2, 2, 6, 6, "9", "8", 5), True),        # final-set 10-point tiebreak at 9-8
    ((2, 2, 6, 6, "6", "5", 5), False),       # 6-5 is not enough in a 10-point tiebreak
    ((2, 1, 6, 6, "6", "5", 5), True),        # 7-point tiebreak in the 4th set
    ((2, 1, 5, 5, "40", "15", 5), False),     # 6-5 does not win the set
])
def test_championship_points(args, expected):
    assert wins_match_if_won(*args) is expected


def test_methods():
    assert method_of("ace", 1, True) == "ace"
    assert method_of("forced", 1, True) == "serve_winner"
    assert method_of("forced", 4, True) == "forced_error"
    assert method_of("", float("nan"), True) == "not_coded"


@pytest.mark.skipif(not OUT.exists(), reason="run src/intro_worm.py first")
def test_output_file():
    d = json.loads(OUT.read_text())
    s, ck = d["summary"], d["meta"]["checks"]
    assert s["score_derived"] == s["score_official"]
    assert all(a == b for a, b in ck["points_won_vs_overview"].values())
    assert d["points"][-1]["diff"] == s["points_won"]["Jannik Sinner"] - s["points_won"]["Carlos Alcaraz"]
    assert ck["points"] - len(ck["uncoded_points"]) == ck["sankey_points"]
    saved = [a for a in d["annotations"] if a["saved"]]
    assert len(saved) == 3 and all(a["player"] == "Jannik Sinner" for a in saved)
