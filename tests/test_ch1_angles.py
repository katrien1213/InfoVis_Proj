"""Tests for 1.1b shot features (src/ch1_wide_angles.py)."""
from pathlib import Path
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch1_wide_angles import CLASSES, PER_CLASS, shot_features  # noqa: E402

SAMPLE = ROOT / "Data" / "processed" / "ch1" / "he_pcp_sample.csv"


def strike(i, hit, bounce, flipped, won, end="Winner"):
    """hit/bounce are raw (x, y); normalised = rotated 180° when flipped."""
    sgn = -1 if flipped else 1
    return {"match_id": "m", "point_key": "p", "strike_index": i, "hitter_won_point": won, "flipped": flipped,
            "hit_x": hit[0], "hit_y": hit[1], "n_hit_x": sgn * hit[0], "n_hit_y": sgn * hit[1],
            "n_bounce_x": sgn * bounce[0], "n_bounce_y": sgn * bounce[1], "point_end_type": end}


def test_angle_sign_and_opponent_frame():
    # strike 2 hit from the far end (raw x > 0, so flipped) toward the near half;
    # strike 3 is the opponent's contact at the near end.
    rows = [strike(1, (-11.5, 0.5), (5.0, -1.0), False, True),
            strike(2, (12.0, -1.0), (-8.0, -4.0), True, False, "Forced Error"),
            strike(3, (-12.5, -3.5), (7.0, 1.0), False, True, "Forced Error")]
    f = shot_features(pd.DataFrame(rows)).set_index("shot_uid")
    s2 = f.loc["m|p|2"]
    # normalised: hit (-12, 1) -> bounce (8, 4): dy = 3 toward the hitter's left, dx = 20
    assert s2["angle_deg"] == pytest.approx(np.degrees(np.arctan2(3, 20)))
    # opponent's raw (-12.5, -3.5) rotated with strike 2 -> (12.5, 3.5): far side, hitter's left
    assert s2["opp_depth_m"] == pytest.approx(12.5) and s2["opp_lateral_m"] == pytest.approx(3.5)
    assert s2["opp_from_sideline_m"] == pytest.approx(4.115 - 3.5)
    # strike 3 is the last strike and the point ended in an error: strike 2's opponent erred... but
    # strike 2's hitter lost the point here, so it is not an opp_error.
    assert s2["class"] == "lost"


def test_opponent_error_class_and_winner_flag():
    rows = [strike(1, (-11.5, 0.5), (5.0, -1.0), False, True, "Unforced Error"),
            strike(2, (12.0, -1.0), (-8.0, -4.0), True, True, "Unforced Error"),
            strike(3, (-12.0, 2.0), (2.0, 0.0), False, False, "Unforced Error")]
    f = shot_features(pd.DataFrame(rows)).set_index("shot_uid")
    assert f.loc["m|p|2", "class"] == "opp_error"
    # strike 3 has no next shot: not tracked, and its hitter lost, so not a winner
    assert not f.loc["m|p|3", "next_tracked"] and not f.loc["m|p|3", "is_winner"]


def test_serves_and_own_half_bounces_excluded():
    rows = [strike(1, (-11.5, 0.5), (5.0, -1.0), False, True),
            strike(2, (12.0, -1.0), (0.5, 0.0), True, False)]   # normalised bounce at -0.5: into the net
    assert shot_features(pd.DataFrame(rows)).empty


@pytest.mark.skipif(not SAMPLE.exists(), reason="run src/ch1_wide_angles.py first")
def test_sample_is_balanced_and_complete():
    s = pd.read_csv(SAMPLE)
    assert s["class"].value_counts().to_dict() == {c: PER_CLASS for c in CLASSES}
    assert s["shot_uid"].is_unique
    assert s.drop(columns=["gender", "surface"]).notna().all().all()


# ---- fix.md 2.1: rebuilt sample, hit bands, per-band diffs, A1 small panel
import json  # noqa: E402

BINS = ROOT / "Data" / "processed" / "ch1" / "he_angle_bins.json"
A1 = ROOT / "Data" / "processed" / "ch1" / "he_repeat_placement.json"


@pytest.mark.skipif(not BINS.exists(), reason="run src/ch1_wide_angles.py first")
def test_rebuilt_sample_and_rates():
    d = json.loads(BINS.read_text())
    c = d["meta"]["sample_counts"]
    assert c["rally_shots_tracked_hit"] == c["direction_from_bounce"] + c["direction_from_net_crossing"] + c["dropped_no_direction"]
    assert d["meta"]["shots"] == c["direction_from_bounce"] + c["direction_from_net_crossing"]
    top = [r for r in d["rows"] if r["gender"] == "all" and r["surface"] == "all"]
    assert sum(r["n"] for r in top) == d["meta"]["shots"]
    # own errors stay inside 0–40% in every pooled cell; only the documented out-wide straight cell may exceed it
    assert all(0 <= r["own_error_rate"] <= 0.4 for r in d["rows"] if not r["masked"])
    for g, cells in d["diffs"].items():
        for band in ("all", "standardised", "centre", "side", "wide"):
            v = cells[f"{band}:won"]
            assert v["ci_low"] <= v["diff"] <= v["ci_high"], (g, band)


@pytest.mark.skipif(not (BINS.exists() and A1.exists()), reason="needs both outputs")
def test_repeat_panel_equals_a1():
    d, a1 = json.loads(BINS.read_text()), json.loads(A1.read_text())
    ref = {(o["gender"], o["surface"], o["kind"]): o["rate"] for o in a1["overall"] if o["definition"] == "zone"}
    for r in d["repeat_diff"]:
        if r["zone"] == "overall" and r["diff"] is not None:
            assert r["rate_repeat"] == pytest.approx(ref[(r["gender"], r["surface"], "repeat")], abs=1e-4)
            assert r["rate_other"] == pytest.approx(ref[(r["gender"], r["surface"], "other")], abs=1e-4)
