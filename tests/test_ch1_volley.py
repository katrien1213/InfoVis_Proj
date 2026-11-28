"""Tests for 1.2b (src/ch1_volley_win_rate.py)."""
from pathlib import Path
import json
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch1_volley_win_rate import cell, volley_points  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch1" / "volley_win_rate.json"


def shots_frame(rows):
    return pd.DataFrame(rows, columns=["match_id", "Pt", "shot_idx", "hitter", "hitter_name", "stroke"])


def test_volley_rule_includes_volleys_excludes_overheads_and_serves():
    shots = shots_frame([
        ("m", 1, 0, 1, "A", "serve"), ("m", 1, 1, 2, "B", "f"), ("m", 1, 2, 1, "A", "v"),   # A volley
        ("m", 2, 0, 2, "B", "serve"), ("m", 2, 1, 1, "A", "b"), ("m", 2, 2, 2, "B", "o"),   # B overhead only
        ("m", 3, 0, 1, "A", "serve"), ("m", 3, 1, 2, "B", "j"), ("m", 3, 2, 1, "A", "h"),   # B swinging, A half-volley
        ("m", 3, 3, 2, "B", "z"),                                                            # B again: counted once
    ])
    points = pd.DataFrame({"match_id": ["m"] * 3, "Pt": [1, 2, 3], "PtWinner": [1, 2, 2]})
    v = volley_points(shots, points).set_index("player")
    assert v.loc["A", "volley_pts"] == 2 and v.loc["A", "volley_won"] == 1   # won pt 1, lost pt 3
    assert v.loc["B", "volley_pts"] == 1 and v.loc["B", "volley_won"] == 1   # pt 3 once; pt 2 overhead excluded


def test_winner_comes_from_ptwinner_not_shot_order():
    # The volley is the last shot, but MCP says the other player won the point.
    shots = shots_frame([("m", 1, 0, 1, "A", "serve"), ("m", 1, 1, 2, "B", "f"), ("m", 1, 2, 1, "A", "v")])
    points = pd.DataFrame({"match_id": ["m"], "Pt": [1], "PtWinner": [2]})
    assert volley_points(shots, points).set_index("player").loc["A", "volley_won"] == 0


def test_cell_pools_points_and_masks_small_cells():
    # CIs resample matches (fix.md ④), so each player-match row carries its match_id.
    part = pd.DataFrame({"match_id": ["a", "a", "b"], "net_pts": [10, 15, 5], "net_won": [7, 9, 2]})
    c = cell({"gender": "all"}, part, "net")
    assert c["n_points"] == 30 and c["won"] == 18 and c["rate"] == pytest.approx(0.6)
    assert not c["masked"] and c["ci_low"] <= 0.6 <= c["ci_high"]
    assert c["ci_low_wilson"] < 0.6 < c["ci_high_wilson"]


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch1_volley_win_rate.py first")
def test_output_tiers_sum_to_all_ranked():
    cells = pd.DataFrame(json.loads(OUT.read_text())["cells"])
    tiers = cells.loc[cells["tier"] != "All ranked"].groupby(["gender", "surface", "measure"])["n_points"].sum()
    alls = cells.loc[cells["tier"] == "All ranked"].set_index(["gender", "surface", "measure"])["n_points"]
    assert (tiers == alls.loc[tiers.index]).all()
