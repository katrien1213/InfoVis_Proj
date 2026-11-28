"""Tests for 2.1d (src/ch2_serve_minimax.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pytest
from scipy import stats

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_serve_minimax import equal_rates_test, runs_z, side_from_score  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2"


# ---------- court side from the score ----------

@pytest.mark.parametrize("pts,tb,side", [("0-0", False, "deuce"), ("15-0", False, "ad"), ("40-40", False, "deuce"),
                                         ("AD-40", False, "ad"), ("40-AD", False, "ad"), ("0-0", True, "deuce"),
                                         ("3-2", True, "ad"), ("6-6", True, "deuce"), ("bad", False, None)])
def test_side_from_score(pts, tb, side):
    assert side_from_score(pts, tb) == side


# ---------- runs test ----------

def test_runs_known_sequences():
    # TTWW: 1 switch; n1 = n2 = 2 -> E[runs] = 3, so 2 expected switches; too few switches -> z < 0
    r = runs_z(list("TTWW"))
    assert r["switches"] == 1 and r["expected"] == pytest.approx(2.0) and r["z"] < 0
    # TWTW: 3 switches, more than expected -> z > 0
    r = runs_z(list("TWTW"))
    assert r["switches"] == 3 and r["z"] > 0
    assert runs_z(list("TTTT")) is None


def test_runs_z_matches_formula():
    seq = list("TTWTWWWTTWTW")
    r = runs_z(seq)
    n1, n2 = seq.count("T"), seq.count("W")
    n = n1 + n2
    mu = 1 + 2 * n1 * n2 / n
    var = 2 * n1 * n2 * (2 * n1 * n2 - n) / (n ** 2 * (n - 1))
    assert r["z"] == pytest.approx((r["switches"] + 1 - mu) / np.sqrt(var))


# ---------- equal-rates test ----------

def test_chi2_used_when_expected_counts_large():
    rng = np.random.default_rng(0)
    d = np.repeat([0, 1, 2], 60)
    w = rng.random(180) < 0.6
    stat, p, method = equal_rates_test(d, w, rng)
    assert method == "chi2"
    table = np.array([[w[d == j].sum() for j in range(3)], [(~w[d == j]).sum() for j in range(3)]])
    ref = stats.chi2_contingency(table, correction=False)
    assert stat == pytest.approx(ref.statistic) and p == pytest.approx(ref.pvalue)


def test_permutation_used_when_body_is_rare():
    rng = np.random.default_rng(0)
    d = np.r_[np.zeros(30, int), np.ones(3, int), np.full(30, 2)]
    w = rng.random(63) < 0.6
    _, p, method = equal_rates_test(d, w, rng)
    assert method == "permutation" and 0 < p <= 1


def test_degenerate_units():
    rng = np.random.default_rng(0)
    assert equal_rates_test(np.zeros(20, int), np.ones(20, bool), rng)[2] == "degenerate"


def test_calibration_null_p_roughly_uniform():
    # Under the null (same win rate for every direction) p values should not pile up below 0.05.
    rng = np.random.default_rng(42)
    ps = [equal_rates_test(np.repeat([0, 2], 40), rng.random(80) < 0.65, rng)[1] for _ in range(400)]
    assert 0.02 < np.mean(np.array(ps) < 0.05) < 0.09


# ---------- output files ----------

@pytest.mark.parametrize("src", ["he", "mcp"])
def test_output_files(src):
    u, r = OUT / f"{src}_minimax_units.json", OUT / f"{src}_minimax_runs.json"
    if not u.exists() or not r.exists():
        pytest.skip("run src/ch2_serve_minimax.py first")
    units, runs = json.loads(u.read_text()), json.loads(r.read_text())
    for p in (u, r):
        assert p.stat().st_size < 5 * 1024 * 1024 and p.with_suffix(".md").exists()
    for x in units["units"]:
        assert 0 <= x["p"] <= 1 and 0 <= x["p_cal"] <= 1
        assert x["n"] == sum(x["dirs"][k]["n"] for k in ("T", "Body", "Wide"))
        if x["subset"] == "all":
            assert x["n"] >= 40 and x["dirs"]["T"]["n"] >= 10 and x["dirs"]["Wide"]["n"] >= 10
    g = {(x["subset"], x["serve_no"], x["gender"]): x for x in units["groups"]}
    assert g[("all", 1, "all")]["units"] == g[("all", 1, "M")]["units"] + g[("all", 1, "W")]["units"]
    for s in runs["sequences"]:
        assert s["n"] >= 10 and s["n"] == s["n_T"] + s["n_Wide"] and 0 <= s["switches"] <= s["n"] - 1
