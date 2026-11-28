"""Tests for 4.1b score situations, attribution and ratio CI (src/ch4_winner_error.py)."""
from pathlib import Path
import json
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_winner_error import attribute, ratio_ci, score_situation  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "winner_error_ratio.json"


# ---------- three known score scenarios ----------

def test_serving_for_the_set_at_5_4_40_15():
    f = score_situation(sets_s=0, sets_r=0, gm_s=5, gm_r=4, pts="40-15", best_of=3, final_tb_to=10)
    assert f["set_point"] and f["game_point"]
    assert not f["break_point"] and not f["tiebreak"] and not f["match_point"]
    assert f["regular"]  # regular = not a break point


def test_seven_point_tiebreak_at_6_5():
    f = score_situation(sets_s=1, sets_r=0, gm_s=6, gm_r=6, pts="6-5", best_of=5, final_tb_to=10)
    assert f["tiebreak"] and f["set_point"] and f["tiebreak_key"]
    assert not f["break_point"] and not f["game_point"] and not f["match_point"]


def test_final_set_ten_point_tiebreak_returner_match_point():
    # Two sets all in a best-of-5; returner leads 9-8 in the 10-point tiebreak -> match point for the returner.
    f = score_situation(sets_s=2, sets_r=2, gm_s=6, gm_r=6, pts="8-9", best_of=5, final_tb_to=10)
    assert f["tiebreak"] and f["set_point"] and f["match_point"] and f["tiebreak_key"]
    # The same score in a 7-point tiebreak (non-final set) would already be over; 6-5 there is not 10-point logic.
    g = score_situation(sets_s=2, sets_r=2, gm_s=6, gm_r=6, pts="6-5", best_of=5, final_tb_to=10)
    assert not g["set_point"] and not g["tiebreak_key"]


# ---------- other score edges ----------

@pytest.mark.parametrize("pts,bp,gp", [("30-40", True, False), ("40-AD", True, False), ("AD-40", False, True),
                                       ("40-40", False, False), ("0-40", True, False), ("40-0", False, True)])
def test_break_and_game_points(pts, bp, gp):
    f = score_situation(0, 0, 2, 2, pts, 3, 10)
    assert (f["break_point"], f["game_point"]) == (bp, gp)
    assert f["regular"] == (not bp)


def test_break_at_5_6_is_set_point_but_5_5_is_not():
    assert score_situation(0, 0, 5, 6, "30-40", 3, 10)["set_point"]      # returner 6-5 up, breaks to 7-5
    assert not score_situation(0, 0, 5, 5, "30-40", 3, 10)["set_point"]  # break to 6-5 does not end the set


def test_tour_finals_final_set_tiebreak_goes_to_seven():
    f = score_situation(1, 1, 6, 6, "6-5", 3, 7)
    assert f["set_point"] and f["match_point"]


# ---------- attribution ----------

@pytest.mark.parametrize("end,rc,server_won,expected", [
    ("ace", 1, True, (1, 0, 0, 0)),
    ("unreturnable", 1, True, (1, 0, 0, 0)),
    ("forced", 1, True, (1, 0, 0, 0)),         # forced error on the return = serve winner (MCP svc_winners)
    ("forced", 4, True, (0, 0, 0, 0)),         # forced error in a rally: neither a winner nor unforced
    ("winner", 5, True, (1, 0, 0, 0)),
    ("winner", 2, False, (0, 0, 1, 0)),        # return / rally winner by the returner
    ("unforced", 3, True, (0, 0, 0, 1)),       # returner erred
    ("unforced", 4, False, (0, 1, 0, 0)),      # server erred
    ("double_fault", 0, False, (0, 0, 0, 0)),  # double faults are not unforced errors
])
def test_attribution(end, rc, server_won, expected):
    a = attribute(end, rc, server_won)
    assert (a["w_s"], a["u_s"], a["w_r"], a["u_r"]) == expected


# ---------- ratio CI ----------

@pytest.mark.parametrize("w,u", [(40, 20), (5, 30), (100, 99), (1, 1)])
def test_ratio_ci_contains_ratio(w, u):
    r = ratio_ci(w, u)
    assert r["ci_low"] <= r["ratio"] <= r["ci_high"]
    assert r["share"] == pytest.approx(w / (w + u), abs=1e-4)


def test_ratio_ci_edges():
    assert ratio_ci(0, 0)["ratio"] is None
    r = ratio_ci(12, 0)
    assert r["ratio"] is None and r["ci_high"] is None and r["ci_low"] > 0


# ---------- output file ----------

@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_winner_error.py first")
def test_output_file():
    data = json.loads(OUT.read_text())
    assert OUT.stat().st_size < 5 * 1024 * 1024
    assert data["summary"]
    agree = data["meta"]["checks"]["bp_agreement"]
    # n agrees on ~98%: the rest are BPs among the 0.13% unparsed points, or 1-2 point score-recording quirks.
    assert min(agree.values()) > 0.97
    for c in data["cells"]:
        assert c["masked"] == (c["n_points"] < 30 or c["winners"] + c["unforced"] < 30)
        if c["ratio"] is not None and c["ci_high"] is not None:
            assert c["ci_low"] <= c["ratio"] <= c["ci_high"]
    # Pooled regular + break point = all service points, per gender x tier x role.
    by = {(c["gender"], c["tier"], c["role"], c["situation"]): c for c in data["cells"] if c["version"] == "derived"}
    n_all = data["meta"]["checks"]["points"] - data["meta"]["checks"]["unparsed"]
    assert by[("all", "all", "serve", "regular")]["n_points"] + by[("all", "all", "serve", "break_point")]["n_points"] == n_all
