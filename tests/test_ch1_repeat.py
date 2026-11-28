"""Tests for 1.1a pair construction (src/ch1_repeat_placement.py)."""
from pathlib import Path
import sys

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch1_repeat_placement import build_pairs, wilson  # noqa: E402


def point(match, key, bounces, won_by="A"):
    """Strikes 1..n, server A then alternating; bounces = [(x, y, depth, lateral), ...]."""
    rows = []
    for i, (x, y, d, lat) in enumerate(bounces, start=1):
        hitter = "A" if i % 2 == 1 else "B"
        rows.append({"match_id": match, "point_key": key, "strike_index": i, "hitter_id": hitter,
                     "hitter_won_point": hitter == won_by, "n_bounce_x": x, "n_bounce_y": y,
                     "depth_zone": d, "lateral_zone": lat})
    return rows


def test_pairs_are_same_player_k_and_k_plus_2_and_skip_serves():
    s = pd.DataFrame(point("m1", "1_1_1", [
        (5.0, 0.0, "short", "centre"),     # 1 serve (A) — never the first shot of a pair
        (10.0, 2.0, "deep", "left"),       # 2 B
        (10.0, -2.0, "deep", "right"),     # 3 A
        (10.5, 2.5, "deep", "left"),       # 4 B: same zone as 2, 0.7 m away
        (7.0, 2.0, "mid", "left"),         # 5 A: different zone from 3
        (7.0, 0.5, "mid", "centre"),       # 6 B: different zone from 4, 4.3 m away
    ], won_by="B"))
    p = build_pairs(s, r=1.5).sort_values("k")
    assert list(p["k"]) == [2, 3, 4]
    assert list(p["repeat_zone"]) == [True, False, False]
    assert list(p["repeat_distance"]) == [True, False, False]
    assert list(p["won"]) == [True, False, True]   # B won the point; pair (3,5) belongs to A


def test_zone_and_distance_rules_differ():
    s = pd.DataFrame(point("m1", "1_1_2", [
        (5.0, 0.0, "short", "centre"),
        (9.0, 1.3, "mid", "centre"),       # 2 B
        (8.0, 0.0, "mid", "centre"),       # 3 A
        (9.3, 1.45, "deep", "left"),       # 4 B: 0.33 m from shot 2 but another zone
    ]))
    p = build_pairs(s, r=1.5)
    assert len(p) == 1 and not p["repeat_zone"].iloc[0] and p["repeat_distance"].iloc[0]


def test_pairs_need_both_bounces_on_opponent_half_and_stay_within_point():
    rows = point("m1", "a", [(5, 0, "short", "centre"), (-0.5, 0, "own_half", "centre"), (9, 0, "mid", "centre"),
                             (9, 0, "mid", "centre")])
    rows += point("m1", "b", [(5, 0, "short", "centre"), (9, 0, "mid", "centre")])
    p = build_pairs(pd.DataFrame(rows), r=1.5)
    assert p.empty   # point a: shot 2 into the net; point b: too short; no pair across points


def test_wilson_matches_known_value():
    lo, hi = wilson(50, 100)
    assert abs(lo - 0.4038) < 1e-3 and abs(hi - 0.5962) < 1e-3
