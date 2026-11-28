"""1.1 robustness (src/ch2_minimax_robust.py): randomised Fisher exact test and the fields it adds."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pytest
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_minimax_robust import SENTENCE_START, fisher_rand_p, with_sentence  # noqa: E402

CH2 = ROOT / "Data" / "processed" / "ch2"


@pytest.mark.parametrize("t", [(5, 10, 2, 9), (30, 50, 20, 45), (0, 4, 3, 3), (12, 20, 12, 20), (40, 60, 25, 55)])
def test_u_equal_one_is_scipy_two_sided_fisher(t):
    tw, tn, ww, wn = t
    assert fisher_rand_p(*t, 1.0) == pytest.approx(stats.fisher_exact([[tw, tn - tw], [ww, wn - ww]]).pvalue, rel=1e-9)


def test_p_in_unit_interval_and_degenerate_tables():
    assert fisher_rand_p(3, 10, 4, 10, 0.0) >= 0
    assert fisher_rand_p(3, 10, 4, 10, 1.0) <= 1
    assert fisher_rand_p(0, 10, 0, 10, 0.5) == 1.0     # nobody won: no information
    assert fisher_rand_p(5, 5, 0, 0, 0.5) == 1.0       # one direction never used


def test_uniform_under_the_null():
    rng = np.random.default_rng(7)
    ps = []
    for _ in range(3000):
        tn, wn = rng.integers(10, 80, 2)
        q = rng.uniform(0.5, 0.8)
        ps.append(fisher_rand_p(int(rng.binomial(tn, q)), int(tn), int(rng.binomial(wn, q)), int(wn), rng.random()))
    assert stats.kstest(ps, "uniform").pvalue > 0.01


def test_summary_sentence_is_replaced_not_stacked():
    doc = {"groups": [{"subset": "all", "serve_no": 1, "gender": g,
                       "robust": {"ks_p": 0.5, "units": 10, "share_p05": 0.05}} for g in ("M", "W")]}
    once = with_sentence("Base.", doc)
    assert with_sentence(once, doc) == once and once.count(SENTENCE_START) == 1


@pytest.mark.parametrize("key", ["he", "mcp"])
def test_outputs(key):
    path = CH2 / f"{key}_minimax_units.json"
    if not path.exists():
        pytest.skip("run src/ch2_minimax_robust.py first")
    doc = json.loads(path.read_text())
    if "robustness" not in doc["meta"]:
        pytest.skip("run src/ch2_minimax_robust.py first")
    assert all(0 <= u["p_fisher_rand"] <= 1 for u in doc["units"])
    g = {(x["subset"], x["serve_no"], x["gender"]): x for x in doc["groups"]}
    for subset in ("all", "break_point"):
        for s in (1, 2):
            a, m, w = g[(subset, s, "all")], g[(subset, s, "M")], g[(subset, s, "W")]
            assert m["units"] + w["units"] == a["units"]
            assert m["serves"] + w["serves"] == a["serves"]
            assert a["robust"]["units"] == a["units"]
            assert a["robust"]["cal_ks_stat"] < 0.2      # shuffled payoffs: p values close to uniform
    if key == "he":
        assert g[("all", 1, "all")]["units"] == 824     # H first serves (fix.md 1.1)
    assert SENTENCE_START in doc["summary"]
