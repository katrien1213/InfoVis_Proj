"""Tests for 2.2b (src/ch2_shot_share.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_diversity import TYPES  # noqa: E402
from ch2_shot_share import CATS, pooled_shares  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2" / "shot_share.json"


def toy():
    rows = []
    for i, p in enumerate(["a", "a", "b", "c"]):
        row = {c: 0 for c in CATS}
        row.update({"player": p, "FH drive": 10 + i, "BH drive": 5, "Volley": i})
        rows.append(row)
    return pd.DataFrame(rows)


def test_categories_match_2_2a():
    assert CATS == list(TYPES)


def test_pooled_shares_sum_to_one_and_are_seeded():
    one = pooled_shares(toy(), np.random.default_rng(42))
    two = pooled_shares(toy(), np.random.default_rng(42))
    assert one == two
    assert sum(s["share"] for s in one) == pytest.approx(1, abs=1e-3)
    for s in one:
        assert s["ci_low"] <= s["share"] <= s["ci_high"]


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch2_shot_share.py first")
def test_output_shares_sum_to_100_percent():
    d = json.loads(OUT.read_text())
    for g in d["groups"]:
        if g["shares"]:
            assert sum(s["share"] for s in g["shares"]) == pytest.approx(1, abs=2e-3)
    assert len(d["cases"]) == 10
    for c in d["cases"]:
        assert len(c["players"]) == 2 and sum(p["won"] for p in c["players"]) == 1
        for p in c["players"]:
            assert sum(s["share"] for s in p["shares"]) == pytest.approx(1, abs=2e-3)
            assert sum(s["count"] for s in p["shares"]) == p["n_shots"]
