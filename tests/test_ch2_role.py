"""Tests for 2.1b (src/ch2_rally_win_by_role.py)."""
from pathlib import Path
import json
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_rally_win_by_role import BALANCED, server_rows, split_row  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2" / "rally_win_by_role.json"


@pytest.mark.parametrize("row, expected", [("1-3-1", ("1-3", 1)), ("4-6-2", ("4-6", 2)), ("10-1", ("10", 1)),
                                           ("10-2", ("10", 2)), ("1-3", None), ("10", None), ("Total", None)])
def test_split_row(row, expected):
    assert split_row(row) == expected


def test_server_rows_use_row_server_and_pl1_as_server_points():
    rally = pd.DataFrame({"match_id": ["m"] * 4, "row": ["Total", "1-3", "1-3-1", "1-3-2"],
                          "server": ["A", "A", "A", "B"], "returner": ["B", "B", "B", "A"],
                          "pts": [10, 10, 6, 4], "pl1_won": [5, 5, 4, 3]})
    s = server_rows(rally).set_index("serving_player")
    assert list(s["server"]) == ["A", "B"]
    assert s.loc[2, "server_won"] == 3 and s.loc[2, "returner_won"] == 1


def test_balanced_bins_pair_odd_with_even():
    for label, lo, hi in BALANCED[1:-1]:
        assert lo % 2 == 1 and hi == lo + 1, label
    assert BALANCED[0][1:] == (0, 2)   # double faults join the serve/return stage


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch2_rally_win_by_role.py first")
def test_output_reconciliation_and_parity():
    d = json.loads(OUT.read_text())
    rec = d["meta"]["reconciliation"]
    assert rec["bins_sum_to_total"] == 1 and rec["suffix_rows_sum_to_bin"] == 1
    assert rec["suffix_is_server_within_1"] > 0.99 and rec["suffix_is_first_second_serve_exact"] < 0.2
    assert d["parity"]["server_rate_odd_lengths"] > 0.999 and d["parity"]["server_rate_even_lengths"] < 0.001
    bal = pd.DataFrame(d["balanced"])
    assert (bal.groupby(["gender", "surface"])["share_of_points"].sum().sub(1).abs() < 0.002).all()
