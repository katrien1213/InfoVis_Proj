"""Tests for 4.2c (src/ch4_serve_speed.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_serve_speed import MAX_KPH, MIN_KPH, bin_counts, outlier_mask, parse_speed, player_medians  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "he_serve_speed_pressure.json"


def test_parse_speed():
    v = parse_speed(pd.Series(["152 KPH", "152.4 KPH", "0 KPH", None, "fast", " 98 KPH "]))
    assert v.iloc[0] == 152 and v.iloc[1] == pytest.approx(152.4) and v.iloc[5] == 98
    assert v.iloc[[2, 3, 4]].isna().all()


def test_outliers():
    m = outlier_mask(pd.Series([79.9, 80.0, 200.0, 260.0, 260.1, np.nan]))
    assert m.tolist() == [True, False, False, False, True, False]
    assert MIN_KPH == 80 and MAX_KPH == 260


def test_player_medians_threshold_and_diff():
    df = pd.DataFrame({"server": ["a"] * 6 + ["b"] * 3, "bp": [False, False, False, True, True, True, False, True, True],
                       "speed": [180, 182, 184, 176, 178, 200, 150, 150, 160]})
    pm = player_medians(df, 3).set_index("server")
    assert list(pm.index) == ["a"]                          # b has only 2 break-point serves
    assert pm.loc["a", "median_reg"] == 182 and pm.loc["a", "median_bp"] == 178 and pm.loc["a", "diff"] == -4


def test_bins():
    c = bin_counts(np.array([80, 84.9, 85, 259.9, 260]))
    assert c[0] == 2 and c[1] == 1 and c.sum() == 5          # numpy puts the right edge in the last bin


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_serve_speed.py first")
def test_output_file():
    d = json.loads(OUT.read_text())
    ck = d["meta"]["checks"]
    assert ck["bp_first_in_with_direction_4_1a"] == 8225
    assert ck["bp_first_in_with_direction_and_speed"] <= 8225
    for c in d["grid"]["cells"]:
        assert sum(c["counts"]) == c["n"]
    for p in d["paired"]:
        if p["n_players"] > 1:
            assert p["ci"][0] <= p["mean_diff"] <= p["ci"][1]
    pl = pd.DataFrame(d["players"])
    assert (pl["n_bp"] >= 10).all()
    assert OUT.with_suffix(".md").exists()


# ---- fix.md 4.2: speed tiers
def test_speed_tiers_partition_players():
    import json
    d = json.loads((ROOT / "Data" / "processed" / "ch4" / "he_serve_speed_pressure.json").read_text())
    paired = {(p["serve_no"], p["set"], p["gender"]): p["n_players"] for p in d["paired"]}
    groups = {}
    for t in d["tiers"]:
        groups.setdefault((t["serve_no"], t["set"], t["gender"]), []).append(t)
    for k, ts in groups.items():
        assert sum(t["n_players"] for t in ts) == paired[k]
        assert sum(t["share_of_bp_serves"] for t in ts) == pytest.approx(1, abs=1e-3)
        assert sum(t["share_of_regular_serves"] for t in ts) == pytest.approx(1, abs=1e-3)
    assert all(p["tier"] in ("slow", "mid", "fast") for p in d["players"])
