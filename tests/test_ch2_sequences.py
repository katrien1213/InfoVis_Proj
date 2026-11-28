"""Tests for 2.1c (src/ch2_shot_sequences.py)."""
from pathlib import Path
import json
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch2_shot_sequences import CLASSES, relative_direction, setup_finish_pairs, shot_class  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch2"


@pytest.mark.parametrize("prev, code, expected", [
    ("1", "1", "cross"),   # from the right corner to the opponent's right side: diagonal
    ("1", "3", "line"),    # straight across
    ("3", "3", "cross"),   # e.g. inside-out forehand from the backhand corner: diagonal
    ("3", "1", "line"),    # inside-in
    ("2", "1", "cross"),   # from the middle MCP counts both sides as crosscourt / inside-out
    ("2", "3", "cross"),
    ("1", "2", "mid"),
])
def test_geometric_direction_for_rally_shots(prev, code, expected):
    assert relative_direction("fh", code, "R", prev) == expected
    assert relative_direction("bh", code, "L", prev) == expected   # geometry does not depend on stroke or hand


@pytest.mark.parametrize("side, code, hand, expected", [
    ("fh", "1", "R", "cross"), ("fh", "3", "R", "line"), ("bh", "3", "R", "cross"), ("bh", "1", "R", "line"),
    ("fh", "3", "L", "cross"), ("bh", "1", "L", "cross"),
])
def test_return_direction_uses_hand(side, code, hand, expected):
    assert relative_direction(side, code, hand, None, is_return=True) == expected


def test_shot_classes():
    assert shot_class("serve", "serve", None, "T", "R") == "Serve"
    assert shot_class("v", "volley", "fh", "1", "R", "1") == "Net"
    assert shot_class("o", "overhead", "fh", None, "R") == "Net"
    assert shot_class("u", "drop", "fh", "1", "R", "1") == "Drop/lob/other"
    assert shot_class("f", "groundstroke", "fh", None, "R", "1") == "Drop/lob/other"   # no direction
    assert shot_class("s", "slice", "bh", "3", "R", "1") == "BH slice line"
    assert len(CLASSES) == 15


def test_setup_finish_pairs_same_player_two_shots_apart():
    s = pd.DataFrame({"match_id": ["m"] * 4, "Pt": [1] * 4, "shot_idx": [0, 1, 2, 3], "gender": ["M"] * 4,
                      "surface": ["Hard"] * 4, "cls": ["Serve", "BH mid", "FH cross", "BH cross"],
                      "outcome": ["in_play", "in_play", "winner", "in_play"]})
    p = setup_finish_pairs(s)
    assert list(zip(p["A"], p["R"], p["B"])) == [("Serve", "BH mid", "FH cross"), ("BH mid", "FH cross", "BH cross")]
    assert list(p["winner"]) == [True, False]


@pytest.mark.skipif(not (OUT / "shot_adjacency.json").exists(), reason="run src/ch2_shot_sequences.py first")
def test_sankeys_conserve_flow():
    files = sorted(OUT.glob("sankey_*.json"))
    assert len(files) == 10
    for f in files:
        d = json.loads(f.read_text())
        inflow, outflow = {}, {}
        for link in d["links"]:
            outflow[link["source"]] = outflow.get(link["source"], 0) + link["value"]
            inflow[link["target"]] = inflow.get(link["target"], 0) + link["value"]
            assert sum(link["won_by"].values()) == link["value"]
        for n in d["nodes"]:
            if n["column"] not in ("Serve", "Outcome"):
                assert inflow[n["id"]] == outflow[n["id"]], (f.name, n["id"])
        assert sum(v for k, v in inflow.items() if k.startswith("Outcome|")) == d["points"]


# ---- fix.md 3.2: lift
ADJ = OUT / "shot_adjacency.json"


@pytest.mark.skipif(not ADJ.exists(), reason="run src/ch2_shot_sequences.py first")
def test_lift_columns_average_to_one_and_rules_hold():
    d = json.loads(ADJ.read_text())
    c = pd.DataFrame(d["cells"])
    for _, col in c.loc[c["lift"].notna()].groupby(["gender", "surface", "to"]):
        assert (col["lift"] * col["n"]).sum() / col["n"].sum() == pytest.approx(1, abs=1e-3)
    for h in d["headline"]:
        assert h["winners"] >= 50 and h["lift_ci_low"] > 1
        assert h["lift_ci_low"] <= h["lift"] <= h["lift_ci_high"]
    cells = c.set_index(["gender", "surface", "from", "to"])
    for t in d["top_lift"]:
        assert t["winners"] >= 20 and t["n"] >= 30 and t["lift_ci_low"] > 1
        assert t["pair_n"] == cells.loc[(t["gender"], "all", t["setup"], t["finish"]), "n"]
        assert t["lift"] == pytest.approx(t["conversion"] / t["column_conversion"], rel=2e-3)
    for g in ("all", "M", "W"):
        lifts = [t["lift"] for t in d["top_lift"] if t["gender"] == g]
        assert len(lifts) <= 8 and lifts == sorted(lifts, reverse=True)
