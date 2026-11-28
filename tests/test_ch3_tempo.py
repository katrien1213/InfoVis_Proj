"""Tests for 3.2b (src/ch3_upset_tempo.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch3_upset_tempo import rally_metrics, underdog_favourite, z_score  # noqa: E402

OUT_DIR = ROOT / "Data" / "processed" / "ch3"
CASES = ["20250604-W-Roland_Garros-QF-Lois_Boisson-Mirra_Andreeva",
         "20250602-M-Roland_Garros-R16-Alexander_Bublik-Jack_Draper",
         "20240713-W-Wimbledon-F-Jasmine_Paolini-Barbora_Krejcikova"]


def test_rally_metrics_counts_double_faults_as_short():
    r = rally_metrics([0, 1, 3, 4, 9, np.nan])  # double fault, ace, 3-shot, 4, 9; NaN dropped
    assert r["n_points"] == 5
    assert r["mean_rally"] == pytest.approx(17 / 5)
    assert r["within3"] == pytest.approx(3 / 5)


def test_z_score_needs_three_matches():
    assert z_score(5.0, [4.0, 4.5]) is None
    assert z_score(None, [4.0, 4.5, 5.0]) is None
    assert z_score(4.0, [4.0, 4.0, 4.0]) is None  # zero spread
    assert z_score(5.0, [3.0, 4.0, 5.0]) == pytest.approx(1.0)


def test_underdog_by_rank_not_order():
    row = {"winner": "A", "loser": "B", "winner_rank": 361, "loser_rank": 6}
    assert underdog_favourite(row) == ("A", "B")
    row = {"winner": "B", "loser": "A", "winner_rank": 6, "loser_rank": 361}
    assert underdog_favourite(row) == ("A", "B")


@pytest.mark.parametrize("mid", CASES)
def test_output_files(mid):
    p = OUT_DIR / f"upset_deviation_{mid}.json"
    if not p.exists():
        pytest.skip("run src/ch3_upset_tempo.py first")
    d = json.loads(p.read_text())
    assert p.with_suffix(".md").exists()
    assert d["summary"] and d["facets"]["gender"] in ("M", "W")
    case = d["case"]
    assert case["underdog_serving"]["n_points"] + case["favourite_serving"]["n_points"] == case["all"]["n_points"]
    for s in d["splits"]:
        c = case[s]
        assert c["mean_rally_ci"][0] <= c["mean_rally"] <= c["mean_rally_ci"][1]
        assert c["within3_ci"][0] <= c["within3"] <= c["within3_ci"][1]
        for name, b in d["baselines"].items():
            bl = b[s]
            assert all(x["match_id"] != mid for x in bl["matches"])          # case match never in its baseline
            assert bl["n_matches"] == len(bl["matches"])
            assert bl["insufficient"] == (bl["n_matches"] < 3)
            if bl["insufficient"]:
                assert bl["z"]["mean_rally"] is None and bl["z"]["within3"] is None
            if name == "favourite_surface":
                assert all(x["surface"] == d["facets"]["surface"] for x in bl["matches"])
    assert d["match"]["below_upset_threshold"] == (d["match"]["rank_gap"] < 30)
