"""Tests for the Chapter 5 ledger (src/ch5_ledger.py): values must re-read from the chapter files, angles follow the rule."""
from pathlib import Path
import json
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch5_ledger import newcombe  # noqa: E402

PROC = ROOT / "Data" / "processed"
OUT = PROC / "ch5" / "conclusion_ledger.json"


@pytest.fixture(scope="module")
def ledger():
    return json.loads(OUT.read_text())


def test_rows_and_doc(ledger):
    ids = [r["id"] for r in ledger["rows"]]
    assert ids == ["choice_1_1a", "choice_1_1b", "choice_2_1d", "choice_2_1e_m", "choice_2_1e_h", "choice_4_2", "choice_2_2c",
                   "structure_2_1b", "structure_2_1b_11", "skill_3_1a", "note_3_1a_rho_m", "note_3_1a_rho_w",
                   "pressure_4_2b", "pressure_4_2c", "note_4_2c_speed", "pressure_4_2d", "note_4_2d_depth"]
    for r in ledger["rows"]:
        assert (r["axis"] == "main") == (r["unit"] == "pp")
        assert r["fig_anchor"] == f"#fig-{r['source_fig']}"
        if r["axis"] == "note" and r.get("note_for"):
            assert r["note_for"] in ids
    assert ledger["meta"]["checks"] == []
    assert OUT.with_suffix(".md").exists()


def test_values_reread_independently(ledger):
    """Read each source file again with hand-written selectors (not the script's helper)."""
    by = {r["id"]: r["estimates"]["same_match"]["value"] for r in ledger["rows"]}
    g = [x for x in json.loads((PROC / "ch2/mcp_minimax_units.json").read_text())["groups"]
         if x["subset"] == "all" and x["serve_no"] == 1 and x["gender"] == "all"][0]
    assert by["choice_2_1d"] == pytest.approx(100 * (g["gap_mean"] - g["gap_mean_null"]), abs=1e-3)
    cells = [c for c in json.loads((PROC / "ch2/rally_win_by_role.json").read_text())["cells"] if c["gender"] == c["surface"] == "all"]
    assert by["structure_2_1b"] == pytest.approx(100 * (sum(c["server_won"] for c in cells) / sum(c["n"] for c in cells) - 0.5), abs=1e-3)
    gap = [x for x in json.loads((PROC / "ch3/radar.json").read_text())["points_won_gap"] if x["gender"] == "all"][0]
    assert by["skill_3_1a"] == pytest.approx(gap["diff_pp"])
    res = json.loads((PROC / "ch4/he_bp_returner.json").read_text())["results"]
    paired = [r for r in res if (r["comparison"], r["perspective"], r["metric"], r["gender"], r["mode"]) == ("bp", "server", "won", "all", "paired")][0]
    assert by["pressure_4_2d"] == pytest.approx(100 * paired["diff"], abs=1e-3)
    assert by["pressure_4_2d"] < 0   # break points tilt the board back toward the returner


def test_levels(ledger):
    for r in ledger["rows"]:
        e = r["estimates"]
        if r["no_correction"]:
            assert e["naive"] == e["same_match"] == e["same_score"]
    bp = [r for r in ledger["rows"] if r["id"] == "pressure_4_2d"][0]
    assert bp["estimates"]["same_score"]["biased"] and not bp["estimates"]["same_match"]["biased"]


def test_board_angles(ledger):
    b = ledger["board"]
    assert [s["tick"] for s in b["steps"]] == ["Choices", "+ The serve", "+ Skill", "+ Break points"]
    for s in b["steps"]:
        assert s["serve_deg"] == pytest.approx(s["serve_pp"] * b["deg_per_pp"], abs=1e-2)
        assert s["skill_deg"] == pytest.approx(s["skill_pp"] * b["deg_per_pp"], abs=1e-2)
    first, serve, skill, bp = b["steps"]
    assert first["serve_deg"] == first["skill_deg"] == 0
    assert serve["serve_deg"] > 0 and skill["skill_deg"] > 0 and bp["serve_deg"] < skill["serve_deg"]


def test_newcombe_brackets_difference():
    lo, hi = newcombe(0.6, 0.55, 0.65, 0.5, 0.45, 0.55)
    assert lo < 0.1 < hi and hi - lo < 0.2


def test_rows_52_reread(ledger):
    by = {r["id"]: r["estimates"] for r in ledger["rows"]}
    w = [x for x in json.loads((PROC / "ch4/mcp_bp_decomp.json").read_text())["levels_summary"] if x["metric"] == "won"][0]
    assert by["pressure_4_2b"]["naive"]["value"] == pytest.approx(100 * w["pooled"]["diff"], abs=1e-3)
    assert by["pressure_4_2b"]["same_match"]["value"] == pytest.approx(100 * w["paired"]["diff"], abs=1e-3)
    assert by["pressure_4_2b"]["same_score"]["value"] == pytest.approx(100 * w["score"]["diff"], abs=1e-3)
    e = [g for g in json.loads((PROC / "ch2/mcp_repeat_switch.json").read_text())["groups"] if g["gender"] == g["subset"] == "all"][0]["effect"]
    assert by["choice_2_1e_m"]["same_match"]["value"] == pytest.approx(100 * e["diff"], abs=1e-3)
    rc = json.loads((PROC / "ch4/clutch_heatmap.json").read_text())["risk_contrast"]
    assert by["choice_4_2"]["same_match"]["value"] == pytest.approx(100 * rc["diff"]["diff"], abs=1e-3)


def test_carried_and_biased_levels(ledger):
    for r in ledger["rows"]:
        e = r["estimates"]
        if e["same_score"].get("carried"):
            assert {k: v for k, v in e["same_score"].items() if k != "carried"} == e["same_match"]
    bp = {r["id"]: r for r in ledger["rows"]}["pressure_4_2d"]["estimates"]
    assert bp["same_score"]["biased"] and bp["same_score"]["value"] > 0


def test_final_break_points_match_intro(ledger):
    """5.3 check: break points re-derived here from intro_winprob.json (4.1b rule) equal the ledger's."""
    w = json.loads((PROC / "intro" / "intro_winprob.json").read_text())

    def bp(p):
        if p["tiebreak"]:
            return False
        s, r = p["points_before"].split("-")
        return (r == "40" and s != "40" and s != "AD") or (s == "40" and r == "AD")
    mine = [p["n"] for p in w["points"] if bp(p)]
    assert [b["n"] for b in ledger["final"]["break_points"]] == mine
    by = ledger["final"]["by_server"]
    assert sum(v["served"] for v in by.values()) == len(mine)
    assert [t["n"] for t in ledger["final"]["top10"]] == [t["n"] for t in w["summary"]["top20"][:10]]


def test_principles_rule(ledger):
    from ch5_ledger import PRINCIPLES, confidence
    by = {r["id"]: r for r in ledger["rows"]}
    assert len(ledger["principles"]) == len(PRINCIPLES)
    for p, out in zip(PRINCIPLES, ledger["principles"]):
        assert all(i in by for i in p["evidence"])
        assert out["confidence"] == confidence(p, by)[0]
        assert out["confidence"] in ("High", "Medium", "Low")
        assert out["anchors"] == [f"#fig-{f}" for f in out["figures"]]
