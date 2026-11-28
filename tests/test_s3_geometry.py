"""Tests for S3 output (Data/interim/shots_he.parquet)."""
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "Data" / "interim" / "shots_he.parquet"
pytestmark = pytest.mark.skipif(not OUT.exists(), reason="run src/he_geometry.py run first")


@pytest.fixture(scope="module")
def s():
    return pd.read_parquet(OUT, columns=["match_id", "point_key", "strike_index", "is_serve", "server_id",
                                         "returner_id", "hitter_id", "hit_x", "hit_y", "n_hit_x", "n_hit_y",
                                         "n_bounce_x", "depth_zone", "court_side"])


def test_every_hitter_hits_toward_plus_x(s):
    x = s["n_hit_x"].dropna()
    assert (x <= 0).all()
    assert (x == 0).sum() <= 5   # 2 strikes are tracked exactly on the net plane (glitch)


def test_rotation_preserves_distance_from_centre(s):
    # A 180° rotation keeps |y|; a mirror in x only would not flip y.
    assert ((s["hit_y"].abs() - s["n_hit_y"].abs()).abs() < 1e-9).all()


def test_hitters_alternate_starting_with_server(s):
    first = s.loc[s["strike_index"] == 1]
    assert (first["hitter_id"] == first["server_id"]).all()
    second = s.loc[s["strike_index"] == 2]
    assert (second["hitter_id"] == second["returner_id"]).all()


def test_point_keys_unique_within_match_only(s):
    # point_ID repeats across matches, so keys must always be (match_id, point_key)
    per_match = s.loc[s["is_serve"]].groupby(["match_id", "point_key"]).size()
    assert (per_match == 1).all()


def test_most_bounces_on_opponent_half(s):
    assert (s["n_bounce_x"].dropna() > 0).mean() > 0.9
