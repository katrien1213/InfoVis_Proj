"""Tests for 4.2 (src/ch4_clutch_heatmap.py): entropy, alt-risk classification, baseline, grid, output."""
from pathlib import Path
import json
import sys

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_clutch_heatmap import alt_risk_kind, norm_entropy, quintile, role_adjusted_expected  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "clutch_heatmap.json"


def test_norm_entropy_bounds():
    assert norm_entropy([10, 10, 10], 3) == pytest.approx(1.0)
    assert norm_entropy([7, 0, 0], 3) == pytest.approx(0.0)
    assert 0 < norm_entropy([5, 1, 0], 3) < 1
    assert np.isnan(norm_entropy([0, 0, 0], 3))


@pytest.mark.parametrize("prev,own,side,hand,expected", [
    ("1", "1", "fh", "R", "other"),           # right-hander's forehand crosscourt
    ("1", "3", "fh", "R", "down_the_line"),
    ("3", "1", "bh", "R", "down_the_line"),
    ("3", "3", "fh", "R", "inside_out"),      # right-hander runs around the backhand, hits crosscourt
    ("3", "3", "bh", "R", "other"),           # backhand crosscourt
    ("1", "1", "fh", "L", "inside_out"),      # mirrored for a left-hander
    ("3", "3", "fh", "L", "other"),
    ("2", "3", "fh", "R", None),              # incoming ball to the middle: hitter's corner unknown
    ("1", "0", "fh", "R", None),              # direction not recorded
])
def test_alt_risk_kind(prev, own, side, hand, expected):
    assert alt_risk_kind(prev, own, side, hand) == expected


def test_role_adjusted_baseline():
    # 60% of HP points on serve: 0.65 * 0.6 + 0.35 * 0.4 = 0.53
    assert role_adjusted_expected(0.65, 0.35, 0.6) == pytest.approx(0.53)
    assert role_adjusted_expected(0.65, 0.35, 1.0) == pytest.approx(0.65)


def test_quintile_assigns_everyone_once():
    v = pd.Series(np.r_[np.ones(20), np.arange(83)])  # many ties
    q = quintile(v)
    assert q.between(1, 5).all() and len(q) == len(v)
    assert q.value_counts().max() - q.value_counts().min() <= 1


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_clutch_heatmap.py first")
def test_output_file():
    data = json.loads(OUT.read_text())
    assert OUT.stat().st_size < 5 * 1024 * 1024
    players = pd.DataFrame(data["players"])
    assert (players["hp_points"] >= data["meta"]["min_hp"]).all()
    for col in ("serve_entropy", "shot_entropy", "variation"):
        assert players[col].dropna().between(0, 1).all()
    cells = pd.DataFrame(data["cells"])
    assert len(cells) == 3 * 2 * 25
    for (g, r), x in cells.groupby(["gender", "risk"]):
        f = players if g == "all" else players.loc[players["gender"] == g]
        assert x["n_players"].sum() == f[["variation", f"risk_{r}"]].notna().all(axis=1).sum()
    assert (cells["masked"] == (cells["n_hp_points"] < 30)).all()
    for c in data["cells"]:
        for k in ("hp_win", "diff"):
            lo, hi = c[f"{k}_ci"]
            if c[k] is not None and c["n_players"] > 1:
                assert lo <= c[k] + 1e-9 and c[k] <= hi + 1e-9


def test_risk_contrast():
    """Added for 5.2: riskiest − safest fifth with a CI; equals the means of the players in those quintiles."""
    import json as _json
    d = _json.loads((Path(__file__).resolve().parents[1] / "Data" / "processed" / "ch4" / "clutch_heatmap.json").read_text())
    rc = d["risk_contrast"]
    for key in ("hp_win", "diff"):
        x = rc[key]
        assert x["ci"][0] <= x["diff"] <= x["ci"][1]
        risky = [p[key] for p in d["players"] if p["rq_main"] == 5]
        safe = [p[key] for p in d["players"] if p["rq_main"] == 1]
        assert x["risky"] == pytest.approx(sum(risky) / len(risky), abs=1e-3)
        assert x["safe"] == pytest.approx(sum(safe) / len(safe), abs=1e-3)
    assert rc["n_safe"] == len(safe) and rc["n_risky"] == len(risky)
