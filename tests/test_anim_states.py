"""Slider-state files (src/anim_states.py) must reproduce the figures they animate."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
import anim_states as A  # noqa: E402


def load(p):
    if not p.exists():
        pytest.skip(f"{p.name} not built; run python src/anim_states.py")
    return json.loads(p.read_text())


# ---------- pure helpers ----------

def test_diag_distance():
    import numpy as np
    assert A.diag_distance(np.array([0.6, 0.5]), np.array([0.6, 0.5])) == 0
    assert A.diag_distance(np.array([0.7]), np.array([0.6])) == pytest.approx(10 / 2 ** 0.5)


def test_captions_follow_numbers():
    tiers = [{"tier": "slow", "mean_diff": 0.5, "share_bp": 0.33, "share_reg": 0.28},
             {"tier": "mid", "mean_diff": 1.0, "share_bp": 0.3, "share_reg": 0.3},
             {"tier": "fast", "mean_diff": 0.2, "share_bp": 0.3, "share_reg": 0.4}]
    c = A.speed_captions({"reg": 174, "bp": 171}, tiers, {"mean_diff": 0.7})
    assert "slower" in c[0] and "174 → 171" in c[0]
    assert "every speed group" in c[1] and "face more break points" in c[1]
    assert c[2].endswith("+0.7 km/h.")
    tiers[2]["mean_diff"] = -0.4
    assert "mixed" in A.speed_captions({"reg": 174, "bp": 171}, tiers, {"mean_diff": 0.7})[1]


# ---------- outputs vs sources ----------

def test_speed_matches_source():
    out = load(A.SPEED_OUT)
    src = json.loads(A.SPEED_IN.read_text())
    assert len(out["cells"]) == len(src["paired"])
    for c in out["cells"]:
        p = next(x for x in src["paired"] if all(x[k] == c[k] for k in ("gender", "serve_no", "set")))
        assert c["pooled"] == {"reg": round(p["pooled_median_reg"], 2), "bp": round(p["pooled_median_bp"], 2)}
        assert c["paired"]["mean_diff"] == pytest.approx(p["mean_diff"], abs=1e-4)
        assert c["n_players_drawn"] == p["n_players"]
        assert len(c["tiers"]) == 3 and len(c["captions"]) == 3
    first = next(c for c in out["cells"] if (c["gender"], c["serve_no"], c["set"]) == ("all", 1, "all"))
    assert first["n_players_drawn"] == 410
    ids = [(x["id"], x["serve_no"], x["set"]) for x in out["players"]]
    assert len(ids) == len(set(ids)), "player key must be unique within a facet"


def test_shrink_ends_match_figure_1_1():
    out = load(A.SHRINK_OUT)
    for src, path in A.UNITS_IN.items():
        doc = json.loads(path.read_text())
        by = {A.unit_id(u): u for u in doc["units"]}
        mine = [u for u in out["units"] if u["source"] == src]
        assert len(mine) == len(doc["units"])
        for u in mine:
            s = by[u["id"]]
            assert len(u["steps"]) == 5
            # Both sides are rounded to 4 dp, so allow one unit in the last place.
            for j, k in enumerate(("T", "Wide")):
                assert u["steps"][0][j] == pytest.approx(s["dirs"][k]["win"], abs=1.01e-4)
                assert u["steps"][-1][j] == pytest.approx(s["dirs"][k]["win_eb"], abs=1.01e-4)
            assert u["sig"] == (s["p"] < 0.05)


def test_shrink_readout_decreases():
    out = load(A.SHRINK_OUT)
    for x in out["readouts"]:
        d = x["mean_dist_pp"]
        assert all(a >= b - 1e-9 for a, b in zip(d, d[1:])), x
