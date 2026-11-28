"""Tests for 2.1e (src/ch2_repeat_switch.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_repeat_switch import fe_logit, make_pairs, unit_table, weighted_effect, z_tier  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2"


def serves(dirs, won, side="deuce", match="m1", server="A", start=0):
    return pd.DataFrame({"match_id": match, "server": server, "side": side, "order": range(start, start + len(dirs)),
                         "direction": list(dirs), "won": won})


def test_pairs_repeat_switch_and_first_unpaired():
    p = make_pairs(serves("TTWT", [True, False, True, True]))
    assert p["repeat"].tolist() == [True, False, False]
    assert p["prev_won"].tolist() == [True, False, True]


def test_pairs_never_mix_sides_or_matches():
    fs = pd.concat([serves("TT", [1, 1], side="deuce"), serves("WW", [1, 1], side="ad"),
                    serves("TW", [1, 0], match="m2")]).astype({"won": bool})
    p = make_pairs(fs)
    assert len(p) == 3   # one pair in each of the three sequences
    assert p.groupby(["match_id", "side"]).size().eq(1).all()


def test_pairs_order_by_time_not_by_row():
    fs = serves("TW", [True, True]).iloc[::-1]   # rows reversed; order column decides
    assert make_pairs(fs)["prev_dir"].tolist() == ["T"]


def test_unit_weighted_effect():
    fs = pd.concat([serves("TTTWW", [1, 1, 1, 0, 0], match="a"), serves("TWTW", [1, 1, 0, 1], match="b")]).astype({"won": bool})
    u = unit_table(make_pairs(fs))
    a = u.set_index("match_id")
    # match a: pairs TT(won) TT(won) TW(lost) WW(lost): repeat 2/3, switch 0/1 -> +0.667; match b: all switches -> no diff
    assert a.loc["a", "diff"] == pytest.approx(2 / 3) and np.isnan(a.loc["b", "diff"])
    assert weighted_effect(u) == pytest.approx(2 / 3)


@pytest.mark.parametrize("z,tier", [(-0.5, "z < 0"), (0.0, "0 ≤ z < 1.96"), (1.95, "0 ≤ z < 1.96"), (1.96, "z ≥ 1.96"), (None, None)])
def test_z_tiers(z, tier):
    assert z_tier(z) == tier


def test_fe_logit_recovers_coefficient():
    rng = np.random.default_rng(1)
    G, n = 300, 40
    g = np.repeat(np.arange(G), n)
    a = rng.normal(0.3, 0.6, G)
    x = rng.integers(0, 2, G * n).astype(float)
    y = (rng.random(G * n) < 1 / (1 + np.exp(-(a[g] + 0.4 * x)))).astype(float)
    r = fe_logit(y, x[:, None], g, g // 3)
    assert r["coef"][0] == pytest.approx(0.4, abs=0.08)
    assert 0 < r["se"][0] < 0.1


@pytest.mark.parametrize("src", ["mcp", "he"])
def test_output_files(src):
    p = OUT / f"{src}_repeat_switch.json"
    if not p.exists():
        pytest.skip("run src/ch2_repeat_switch.py first")
    d = json.loads(p.read_text())
    ck = d["meta"]["checks"]
    # Same input as the 2.1d runs test, apart from one-direction sequences (no runs z) — reconciled exactly.
    assert ck["pairs_in_sequences_ge_10"] - ck["pairs_in_single_direction_sequences_ge_10"] == ck["runs_input_pairs_2_1d"]
    assert ck["pairs"] == ck["tw_first_serves"] - ck["sequences"]
    g = next(x for x in d["groups"] if x["gender"] == "all" and x["subset"] == "all")
    lo, hi = g["effect"]["ci"]
    assert lo <= g["effect"]["diff"] <= hi
    assert sum(t["n_units"] for t in g["dose"]) == g["effect"]["n_units"]
    assert abs(g["null"]["mean"]) < 0.02
    assert p.with_suffix(".md").exists()
