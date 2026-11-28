"""Tests for 2.2c (src/ch2_diversity_winrate.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_diversity_winrate import corr, match_bootstrap, residualize  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2" / "diversity_vs_winrate_summary.json"


def test_residualize_removes_planted_rank_effect():
    rng = np.random.default_rng(0)
    rank = rng.uniform(1, 200, 500)
    noise_x, noise_y = rng.normal(size=500), rng.normal(size=500)
    x = 2 * np.log(rank) + noise_x          # both driven by rank, independent otherwise
    y = -3 * np.log(rank) + noise_y
    X = np.column_stack([np.ones(500), np.log(rank)])
    assert corr(x, y)[0] < -0.5
    assert abs(corr(residualize(x, X), residualize(y, X))[0]) < 0.15


def test_match_bootstrap_keeps_pairs_and_is_seeded():
    x = np.array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
    y = np.array([0.4, 0.6, 0.3, 0.7, 0.45, 0.55])
    clusters = np.array(["a", "a", "b", "b", "c", "c"])
    one = match_bootstrap(x, y, clusters, np.random.default_rng(42))
    two = match_bootstrap(x, y, clusters, np.random.default_rng(42))
    assert np.allclose(one[0], two[0]) and np.allclose(one[1], two[1])


def test_corr_is_invariant_to_flipping_both_signs():
    x, y = np.array([0.1, -0.2, 0.3, -0.05]), np.array([0.02, -0.1, 0.05, 0.01])
    assert corr(x, y)[0] == pytest.approx(corr(-x, -y)[0])


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch2_diversity_winrate.py first")
def test_output_stats_are_consistent():
    d = json.loads(OUT.read_text())
    assert len(d["stats"]) == 3 * 3 * 4
    for s in d["stats"]:
        assert s["r_ci_low"] <= s["r"] <= s["r_ci_high"]
        assert -1 <= s["rho"] <= 1
    assert d["meta"]["excluded"]["unranked_player_matches"] == len(d["meta"]["excluded"]["unranked_list"])


# ---- fix.md 2.3: LOESS and match-bootstrap concordance
import numpy as np  # noqa: E402

from ch2_diversity_winrate import loess_fit  # noqa: E402


def test_loess_recovers_a_straight_line():
    x = np.linspace(0, 1, 200)
    grid = np.linspace(0.1, 0.9, 9)
    assert np.allclose(loess_fit(x, 2 * x - 1, grid), 2 * grid - 1, atol=1e-9)


def test_loess_and_concordance_outputs():
    d = json.loads(OUT.read_text())
    curves = [c for c in d["loess"] if not c["masked"]]
    assert {c["view"] for c in curves} == {"raw", "rank_controlled"}
    for c in curves:
        assert len(c["x"]) == len(c["y"]) == 40
        assert all(lo <= y <= hi for lo, y, hi in zip(c["ci_low"], c["y"], c["ci_high"]))
    wm = next(s for s in d["stats"] if s["view"] == "within_match" and s["gender"] == "all" and s["surface"] == "all")
    assert wm["n"] == d["meta"]["matches_within"] == 629
    assert wm["concordance_ci_low"] <= wm["more_diverse_won_more_points"] <= wm["concordance_ci_high"]
    assert wm["more_diverse_won_more_points"] == pytest.approx(wm["concordance_k"] / wm["n"], abs=1e-4)
