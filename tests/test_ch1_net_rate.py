"""Tests for 1.2a (src/ch1_net_rate.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch1_net_rate import TIERS, cluster_bootstrap, player_rank, tier_of  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch1" / "net_rate_by_tier.json"


@pytest.mark.parametrize("rank, tier", [(1, "Top 10"), (10, "Top 10"), (11, "11–50"), (50, "11–50"),
                                        (51, "51–100"), (100, "51–100"), (101, ">100"), (361, ">100")])
def test_tier_edges(rank, tier):
    assert tier_of(rank) == tier
    assert tier_of(float("nan")) is None


def test_rank_follows_the_player_not_the_position():
    # Winner listed second in the match id: the rank must still follow the name.
    df = pd.DataFrame({"player": ["Amanda Anisimova", "Iga Swiatek"], "winner": ["Iga Swiatek"] * 2,
                       "loser": ["Amanda Anisimova"] * 2, "winner_rank": [4, 4], "loser_rank": [12, 12]})
    assert player_rank(df).tolist() == [12, 4]


def test_cluster_bootstrap_is_seeded_and_resamples_players():
    rates = np.array([0.1, 0.1, 0.1, 0.3])
    players = np.array(["a", "a", "a", "b"])
    one = cluster_bootstrap(rates, players, np.random.default_rng(42))
    two = cluster_bootstrap(rates, players, np.random.default_rng(42))
    assert one == two
    # With only two players, every resample is all-a (0.1), all-b (0.3) or both (0.15).
    assert one[0] == pytest.approx(0.1) and one[1] == pytest.approx(0.3)


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch1_net_rate.py first")
def test_output_cells_complete_and_consistent():
    d = json.loads(OUT.read_text())
    cells = pd.DataFrame(d["cells"])
    assert len(cells) == 3 * 4 * len(TIERS)
    ok = cells.dropna(subset=["mean"])
    assert ((ok["ci_low"] <= ok["mean"]) & (ok["mean"] <= ok["ci_high"])).all()
    assert (cells["masked"] == (cells["n"] < 30)).all()
    # all-gender n = men + women in every surface and tier
    piv = cells.pivot_table(index=["surface", "tier"], columns="gender", values="n")
    assert (piv["all"] == piv["M"] + piv["W"]).all()
