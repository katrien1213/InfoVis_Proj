"""Tests for 3.1a (src/ch3_profiles.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch3_profiles import INDICATORS, percentile, rates  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch3" / "radar.json"


def test_percentile_midrank_and_reversal():
    ref = np.array([0.1, 0.2, 0.3, 0.4])
    assert percentile(0.25, ref) == 50
    assert percentile(0.2, ref) == pytest.approx(37.5)          # 1 below + half of 1 tie, of 4
    assert percentile(0.5, ref) == 100 and percentile(0.0, ref) == 0
    assert percentile(0.5, ref, reverse=True) == 0               # most errors -> lowest percentile


def test_rates_pool_counts():
    df = pd.DataFrame({"first_in": [60, 40], "serve_pts": [100, 50], "first_won": [45, 30], "second_won": [20, 5],
                       "second_pts": [40, 10], "return_pts_won": [30, 10], "return_pts": [80, 40],
                       "winners": [20, 10], "unforced": [15, 25], "points": [180, 90]})
    r = rates(df)
    assert r["first_in"] == pytest.approx(100 / 150)            # pooled, not the mean of 0.6 and 0.8
    assert r["second_won"] == pytest.approx(25 / 50)
    assert set(r) == set(INDICATORS)


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch3_profiles.py first")
def test_output_players_and_tiers():
    d = json.loads(OUT.read_text())
    assert all(p["n_matches"] >= d["meta"]["min_matches"] for p in d["players"])
    for p in d["players"]:
        for v in p["values"].values():
            assert 0 <= v["pct"] <= 100 and v["ci_low"] <= v["rate"] <= v["ci_high"]
        assert p["composite"] == pytest.approx(np.mean([v["pct"] for v in p["values"].values()]), abs=0.1)
    for t in d["tiers"]:
        for v in t["values"].values():
            assert v["ci_low"] <= v["rate"] <= v["ci_high"]
    assert all(c["rho"] < 0 for c in d["rank_index_correlation"])   # a higher rank number = weaker index


def test_points_won_gap():
    """Added for 5.1: Top 10 vs >100 share of points won; CI brackets the estimate; diff matches the two rates."""
    gap = {r["gender"]: r for r in json.loads((ROOT / "Data" / "processed" / "ch3" / "radar.json").read_text())["points_won_gap"]}
    assert set(gap) == {"M", "W", "all"}
    for r in gap.values():
        assert r["ci_low_pp"] <= r["diff_pp"] <= r["ci_high_pp"]
        assert r["diff_pp"] == pytest.approx(100 * (r["top10"]["rate"] - r["outside100"]["rate"]), abs=0.01)
        assert 0.3 < r["outside100"]["rate"] < r["top10"]["rate"] < 0.7
    assert gap["all"]["top10"]["points"] == gap["M"]["top10"]["points"] + gap["W"]["top10"]["points"]
