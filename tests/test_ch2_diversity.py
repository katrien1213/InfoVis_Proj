"""Tests for 2.2a (src/ch2_diversity.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_diversity import AGGREGATES, LEAVES, TYPES, normalized_entropy, overlap_report  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2" / "diversity_by_tier.json"


def test_entropy_normalisation():
    assert normalized_entropy([5, 5, 5, 5, 5]) == pytest.approx(1.0)
    assert normalized_entropy([9, 0, 0, 0, 0]) == pytest.approx(0.0)
    assert 0 < normalized_entropy([8, 1, 1, 0, 0]) < 1
    assert np.isnan(normalized_entropy([0, 0, 0]))


def test_type_categories_are_exclusive_and_cover_all_leaves_but_trick():
    used = "".join(TYPES.values())
    assert len(used) == len(set(used))
    assert set(used) == set(LEAVES) - {"T"}


def test_overlap_report_detects_identities():
    row = {c: 1 for c in LEAVES}
    row.update({k: len(v) for k, v in AGGREGATES.items()})
    row["Total"] = len(LEAVES)
    good = pd.DataFrame([row])
    rep = overlap_report(good)
    assert all(rep[k] == 1 for k in AGGREGATES)
    bad = good.assign(Fside=0)
    assert overlap_report(bad)["Fside"] == 0


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch2_diversity.py first")
def test_output_consistency():
    d = json.loads(OUT.read_text())
    assert all(v == 1 for k, v in d["meta"]["overlap_check"].items() if k in AGGREGATES)
    cells = pd.DataFrame(d["cells"])
    assert ((cells["counts"].map(sum)) == cells["n"]).all()
    ok = cells.dropna(subset=["mean"])
    assert ((ok["ci_low"] <= ok["mean"]) & (ok["mean"] <= ok["ci_high"])).all()
    for key, edges in d["edges"].items():
        assert all(len(c) == len(edges) - 1 for c in cells.loc[cells["index"] == key, "counts"])
