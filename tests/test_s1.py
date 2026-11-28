"""Tests for S1 (src/names.py helpers and the match master tables)."""
from pathlib import Path
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from names import he_surname, mcp_key, normalize_name, side_of, surname_side  # noqa: E402

MCP_OUT = ROOT / "Data" / "processed" / "shared" / "matches_mcp.csv"
HE_OUT = ROOT / "Data" / "processed" / "shared" / "matches_he.csv"


# ---------- helpers ----------

def test_normalize_handles_accents_hyphens_case():
    assert normalize_name("Félix Auger-Aliassime") == normalize_name("Felix Auger Aliassime") == "felixaugeraliassime"
    assert normalize_name("Iga Świątek") == "igaswiatek"
    assert normalize_name(None) == "" and normalize_name(float("nan")) == ""


@pytest.mark.parametrize("raw, expected", [
    ("D.THIEM", "thiem"),
    ("K. KHACHANOV", "khachanov"),
    ("A. Davidovich Fokina", "davidovichfokina"),
    ("C. Suárez Navarro", "suareznavarro"),
    ("J-L.STRUFF", "struff"),
    ("JW.TSONGA", "tsonga"),
    ("Ka. Pliskova", "pliskova"),
    ("AK.SCHMIEDLOVA", "schmiedlova"),
    ("A.LI", "li"),           # a 2-letter surname is kept when it is the last token
])
def test_he_surname(raw, expected):
    assert he_surname(raw) == expected


def test_key_is_order_free_but_includes_round():
    a = mcp_key(2024, "Tour Finals ", "RR", "Jannik Sinner", "Taylor Fritz")
    b = mcp_key(2024, "tour finals", "RR", "Taylor Fritz", "Jannik Sinner")
    f = mcp_key(2024, "Tour Finals", "F", "Taylor Fritz", "Jannik Sinner")
    assert a == b          # player order must not matter
    assert a != f          # same pair, same event, different round -> different match


def test_winner_side_depends_on_name_not_position():
    w = normalize_name("Iga Swiatek")
    assert side_of(w, normalize_name("Amanda Anisimova"), normalize_name("Iga Swiatek")) == 2
    assert side_of(w, normalize_name("Iga Swiatek"), normalize_name("Amanda Anisimova")) == 1
    assert side_of(w, "x", "y") is None


def test_surname_side_and_ambiguity():
    assert surname_side("dominicthiem", "khachanov", "thiem") == 2
    assert surname_side("dominicthiem", "thiem", "thiem") is None


# ---------- real outputs (skip until the script has run) ----------

needs_outputs = pytest.mark.skipif(not (MCP_OUT.exists() and HE_OUT.exists()), reason="run src/s1_matches.py first")


@needs_outputs
def test_mcp_table_shape_and_keys():
    m = pd.read_csv(MCP_OUT)
    assert len(m) == 635 and m["match_id"].is_unique
    assert m["gender"].value_counts().to_dict() == {"M": 350, "W": 285}


@needs_outputs
def test_sinner_fritz_2024_finals_are_two_distinct_links():
    m = pd.read_csv(MCP_OUT)
    sf = m.loc[m["match_id"].str.contains("2024") & m["tournament"].eq("Tour Finals")
               & m["match_id"].str.contains("Sinner") & m["match_id"].str.contains("Fritz")]
    assert sorted(sf["round"]) == ["F", "RR"]
    assert sf["linked"].all() and (sf["winner"] == "Jannik Sinner").all()


@needs_outputs
def test_winner_comes_only_from_sackmann_and_is_one_of_the_players():
    for path in (MCP_OUT, HE_OUT):
        d = pd.read_csv(path)
        has = d["winner"].notna()
        assert (d.loc[has, "winner_source"] == "sackmann").all()
        assert ((d.loc[has, "winner"] == d.loc[has, "player1"]) | (d.loc[has, "winner"] == d.loc[has, "player2"])).all()
        assert (d.loc[has, "winner"] != d.loc[has, "loser"]).all()
        assert d.loc[~d["linked"], "winner"].isna().all()


@needs_outputs
def test_winner_is_not_always_player1():
    # Guard against any code path that silently assumes Player 1 won.
    m = pd.read_csv(MCP_OUT)
    linked = m.loc[m["linked"]]
    assert (linked["winner"] == linked["player2"]).any()


@needs_outputs
def test_he_table_is_singles_only():
    h = pd.read_csv(HE_OUT)
    assert len(h) == 792 and h["match_id"].is_unique
    assert h["league"].value_counts().to_dict() == {"wta": 397, "atp": 395}
