"""Tests for the 2.2 selection block (src/ch1_net_selection.py)."""
from pathlib import Path
import json
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch1_net_selection import measure_block, rally_shots  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch1" / "net_selection.json"


def shots(rows):
    return pd.DataFrame(rows, columns=["match_id", "Pt", "shot_idx", "category", "depth", "approach"])


def test_previous_ball_is_attached_within_the_point_only():
    s = shots([
        ("m", 1, 0, "serve", None, False), ("m", 1, 1, "groundstroke", "7", False),
        ("m", 1, 2, "groundstroke", None, True),       # approach off a short return
        ("m", 1, 3, "slice", "8", False),
        ("m", 1, 4, "groundstroke", None, False),      # baseline off a slice
        ("m", 2, 2, "groundstroke", None, False),      # previous shot missing: dropped
    ])
    r = rally_shots(s).set_index(["Pt", "shot_idx"])
    assert (1, 2) in r.index and (2, 2) not in r.index
    assert r.loc[(1, 2), "group"] == "approach" and bool(r.loc[(1, 2), "prev_short"])
    assert r.loc[(1, 4), "group"] == "baseline" and bool(r.loc[(1, 4), "prev_defensive"])
    assert (1, 3) not in r.index   # a slice is neither an approach nor a drive


def test_measure_block_diff_is_approach_minus_baseline():
    r = pd.DataFrame({"match_id": ["a", "a", "b", "b"], "group": ["approach", "baseline"] * 2,
                      "prev_defensive": [True, False, True, True], "depth_coded": True, "shot_idx": [3, 5, 4, 6]})
    out = measure_block(r, "prev_defensive")
    assert out["approach"]["value"] == 1.0 and out["baseline"]["value"] == 0.5
    assert out["diff"] == pytest.approx(0.5)


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch1_net_selection.py first")
def test_output_consistency():
    d = json.loads(OUT.read_text())
    rows = {(x["gender"], x["measure"]): x for x in d["rows"]}
    assert len(rows) == 9
    for x in d["rows"]:
        for g in ("approach", "baseline"):
            assert x[g]["ci_low"] <= x[g]["value"] <= x[g]["ci_high"]
        assert x["diff"] == pytest.approx(x["approach"]["value"] - x["baseline"]["value"], abs=2e-4)
        assert x["diff_ci_low"] <= x["diff"] <= x["diff_ci_high"]
    for meas in ("prev_short", "prev_defensive", "shot_index"):   # genders partition the pooled shots
        for g in ("approach", "baseline"):
            assert rows[("M", meas)][g]["n"] + rows[("W", meas)][g]["n"] == rows[("all", meas)][g]["n"]
