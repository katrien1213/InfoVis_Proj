"""Match-level cluster bootstrap (src/cluster_boot.py) and the four main-line outputs that use it (fix.md ④)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from cluster_boot import B, SEED, flag_ci, ratio_ci, ratio_ci_matrix  # noqa: E402

PROCESSED = ROOT / "Data" / "processed"
MAIN = {"ch1/he_angle_bins.json": "rows", "ch1/volley_win_rate.json": "cells",
        "ch2/rally_win_by_role.json": "cells", "ch2/shot_adjacency.json": "cells"}


def test_constants():
    assert B == 1000 and SEED == 42


def test_reproducible_and_contains_estimate():
    rng = np.random.default_rng(0)
    k = rng.integers(0, 10, 200).astype(float)
    n = k + rng.integers(1, 10, 200)
    cl = rng.integers(0, 40, 200)
    a, b = ratio_ci(k, n, cl), ratio_ci(k, n, cl)
    assert a == b
    assert a[0] < k.sum() / n.sum() < a[1]


def test_clustering_widens_interval_for_correlated_outcomes():
    # 40 matches of 50 points; whole matches are won or lost -> strong within-match correlation.
    rng = np.random.default_rng(1)
    match_rate = rng.choice([0.2, 0.8], 40)
    flags = pd.Series(np.concatenate([rng.random(50) < p for p in match_rate]))
    clusters = pd.Series(np.repeat(np.arange(40), 50))
    lo, hi = flag_ci(flags, clusters)
    naive_lo, naive_hi = flag_ci(flags, pd.Series(np.arange(len(flags))))   # every point its own cluster
    assert (hi - lo) > 2 * (naive_hi - naive_lo)


def test_matrix_equals_scalar():
    rng = np.random.default_rng(2)
    n = rng.integers(0, 20, (60, 4)).astype(float)
    k = np.floor(n * 0.5)
    lo, hi = ratio_ci_matrix(k, n)
    for j in range(4):
        assert (lo[j], hi[j]) == pytest.approx(ratio_ci(k[:, j], n[:, j], np.arange(60)))


def test_empty_returns_none():
    assert ratio_ci([], [], []) == (None, None)


@pytest.mark.parametrize("rel,key", MAIN.items())
def test_outputs_use_bootstrap_and_keep_wilson(rel, key):
    path = PROCESSED / rel
    if not path.exists():
        pytest.skip(f"run the generating script for {rel}")
    data = json.loads(path.read_text())
    assert data["meta"]["ci_method"].startswith("cluster bootstrap")
    assert "optimistic" not in json.dumps(data["meta"])
    for row in data[key]:
        lows = [k for k in row if k.endswith("ci_low_wilson")]
        assert lows, row
        for low in lows:
            pre = low[: -len("ci_low_wilson")]
            rate = row.get(f"{pre}rate", row.get("conversion", row.get("rate")))
            lo, hi = row[f"{pre}ci_low"], row[f"{pre}ci_high"]
            if rate is None or lo is None:
                continue
            assert lo - 1e-9 <= rate <= hi + 1e-9, (rel, row)
