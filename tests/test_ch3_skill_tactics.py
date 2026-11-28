"""Tests for 3.3 panel (c) (src/ch3_skill_tactics.py)."""
from pathlib import Path
import json

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
CH3 = ROOT / "Data" / "processed" / "ch3"
OUT = CH3 / "skill_vs_rank.json"


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch3_skill_tactics.py first")
def test_rows_are_consistent():
    d = json.loads(OUT.read_text())
    radar = {c["gender"]: c for c in json.loads((CH3 / "radar.json").read_text())["rank_index_correlation"]}
    ranked = pd.read_csv(CH3 / "rank_vs_index.csv").dropna(subset=["rank"]).groupby("gender").size()
    keys = {(r["key"], r["gender"]) for r in d["rows"]}
    assert len(keys) == len(d["rows"]) == 2 * 11
    for r in d["rows"]:
        assert r["rho_ci_low"] <= r["rho"] <= r["rho_ci_high"]
        assert r["n"] <= ranked[r["gender"]]
        if r["key"] == "composite":
            c = radar[r["gender"]]
            assert (r["rho"], r["rho_ci_low"], r["rho_ci_high"]) == (c["rho"], c["rho_ci_low"], c["rho_ci_high"])
