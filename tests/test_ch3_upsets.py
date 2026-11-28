"""Tests for 3.2a (src/ch3_upsets.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch3_upsets import INDICATORS, boot_mean, match_differences  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch3" / "upset_dotplot.json"
KEYS = [k for k, _, _ in INDICATORS]


def toy():
    m = pd.DataFrame({
        "match_id": ["u", "c", "r"], "gender": ["M"] * 3, "round": ["R64"] * 3,
        # upset: the winner is ranked 80 (underdog), listed second; comparison: favourite (5) won; reference: gap 4
        "winner": ["B", "C", "E"], "loser": ["A", "D", "F"],
        "winner_rank": [80, 5, 12], "loser_rank": [10, 90, 8]})
    rows = []
    for mid, players in (("u", "AB"), ("c", "CD"), ("r", "EF")):
        for p in players:
            rows.append({"match_id": mid, "player": p, **{k: 0.5 for k in KEYS}})
    ind = pd.DataFrame(rows)
    ind.loc[ind["player"] == "B", "return_won"] = 0.6       # underdog in the upset
    ind.loc[ind["player"] == "D", "return_won"] = 0.3       # underdog in the comparison
    ind.loc[ind["player"] == "E", "return_won"] = 0.55      # winner in the reference
    return m, ind


def test_groups_and_sides_follow_ranks_not_order():
    m, ind = toy()
    d = match_differences(m, ind, gap=30).set_index("match_id")
    assert d.loc["u", "group"] == "upset" and d.loc["c", "group"] == "comparison" and d.loc["r", "group"] == "reference"
    assert d.loc["u", "return_won"] == pytest.approx(10)    # underdog B − favourite A, in pp
    assert d.loc["c", "return_won"] == pytest.approx(-20)   # underdog D − favourite C
    assert d.loc["r", "return_won"] == pytest.approx(5)     # winner E − loser F


def test_boot_mean_skips_nan_and_is_seeded():
    v = np.array([1.0, np.nan, 3.0])
    a, b = boot_mean(v, np.random.default_rng(42)), boot_mean(v, np.random.default_rng(42))
    assert np.allclose(a, b) and a.min() >= 1 and a.max() <= 3


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch3_upsets.py first")
def test_output_rows():
    d = json.loads(OUT.read_text())
    assert len(d["rows"]) == len(KEYS) * 3 * 2
    for r in d["rows"]:
        for g in r["groups"].values():
            if g["n"]:
                assert g["ci_low"] <= g["mean"] <= g["ci_high"]
        if r["delta"]["mean"] is not None:
            assert r["delta"]["mean"] == pytest.approx(r["groups"]["upset"]["mean"] - r["groups"]["comparison"]["mean"], abs=0.02)
    assert d["meta"]["groups"]["all|all"]["upset"] == 90


# ---- fix.md 3.4: p-values and Holm correction
from ch3_upsets import holm  # noqa: E402


def test_holm_matches_definition():
    p = [0.01, 0.04, 0.03, None, 0.2]
    adj = holm(p)
    assert adj[3] is None
    # sorted 0.01, 0.03, 0.04, 0.2 with m = 4: 0.04, 0.09, max(0.09, 0.08) = 0.09, max(0.09, 0.2) = 0.2
    assert adj[0] == pytest.approx(0.04) and adj[2] == pytest.approx(0.09)
    assert adj[1] == pytest.approx(0.09) and adj[4] == pytest.approx(0.2)


def test_output_p_values():
    import json
    d = json.loads((ROOT / "Data" / "processed" / "ch3" / "upset_dotplot.json").read_text())
    for r in d["rows"]:
        dr, g = r["delta_ref"], r["groups"]
        if dr["mean"] is None:
            continue
        assert dr["mean"] == pytest.approx(g["upset"]["mean"] - g["reference"]["mean"], abs=0.011)
        if dr["p"] is not None:
            assert 0 <= dr["p"] <= dr["p_holm"] <= 1
