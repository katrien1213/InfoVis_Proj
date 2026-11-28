"""Tests for 2.1d extras (src/ch2_minimax_extras.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_minimax_extras import KAPPA_MAX, eb_kappa, null_gaps, shrink, shuffled_runs_z  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2"


def test_shrink_moves_toward_prior():
    assert shrink(10, 10, 0.6, 20) == pytest.approx((10 + 12) / 30)
    assert 0.6 < shrink(10, 10, 0.6, 20) < 1.0
    assert shrink(3, 10, 0.6, 0) == pytest.approx(0.3)


def test_eb_kappa_cap_and_spread():
    rng = np.random.default_rng(0)
    n = np.full(400, 50.0)
    m = np.full(400, 0.6)
    k_null = rng.binomial(50, 0.6, 400).astype(float)           # no spread beyond binomial noise
    assert eb_kappa(k_null, n, m) >= 100
    k_spread = rng.binomial(50, rng.beta(6, 4, 400)).astype(float)  # beta(6,4): kappa = 10
    assert 3 < eb_kappa(k_spread, n, m) < 30
    assert eb_kappa(m * n, n, m) == KAPPA_MAX                    # exactly on the prior


def test_shuffled_runs_tail_shares_not_2_5_percent_for_short_sequences():
    rng = np.random.default_rng(42)
    z = shuffled_runs_z(np.array([1] * 8 + [0] * 2), rng)       # 8 T, 2 Wide: z can never reach +1.96
    assert z.shape == (1000,) and (z >= 1.96).mean() == 0


def test_null_gaps_shape_and_range():
    rng = np.random.default_rng(42)
    d = np.r_[np.zeros(30, int), np.full(30, 2)]
    g = null_gaps(d, (rng.random(60) < 0.6).astype(float), rng)
    assert g.shape == (1000,) and (g >= 0).all() and (g <= 1).all()


@pytest.mark.parametrize("src", ["he", "mcp"])
def test_extras_in_files(src):
    u, r = OUT / f"{src}_minimax_units.json", OUT / f"{src}_minimax_runs.json"
    if not u.exists():
        pytest.skip("run the 2.1d scripts first")
    units, runs = json.loads(u.read_text()), json.loads(r.read_text())
    if "eb" not in units["meta"]:
        pytest.skip("run src/ch2_minimax_extras.py first")
    for x in units["units"]:
        for k in ("T", "Wide"):
            c = x["dirs"][k]
            lo, hi = sorted([c["win"], x["prior_win"]])
            assert lo - 1e-3 <= c["win_eb"] <= hi + 1e-3      # shrunk value lies between raw and prior
    for g in runs["groups"]:
        if g["sequences"]:
            assert 0 < g["cal_expected_too_many"] < 0.05 and 0 <= g["cal_p_too_many"] <= 1
