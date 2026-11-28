"""Tests for 4.2d (src/ch4_bp_returner.py)."""
from pathlib import Path
import json
import math
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_bp_returner import BASELINE, return_geometry, server_end, unit_paired  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "he_bp_returner.json"


def test_server_end():
    assert server_end(-11.9, 5.0) == -1 and server_end(11.9, -5.0) == 1
    assert server_end(float("nan"), 5.0) == -1          # bounce on +x -> server at -x
    assert math.isnan(server_end(float("nan"), float("nan")))


@pytest.mark.parametrize("end", [-1, 1])
def test_return_geometry_both_ends(end):
    # Server at `end`; returner on the other end: contact 1 m behind the baseline, 2 m from the centre;
    # return lands 3 m inside the server's baseline.
    g = return_geometry(end, -end * (BASELINE + 1), 2.0, end * (BASELINE - 3), 3)
    assert g["contact_depth"] == pytest.approx(1.0) and g["contact_lateral"] == pytest.approx(2.0)
    assert g["return_depth"] == pytest.approx(3.0)


def test_return_geometry_wrong_half_and_unreturned():
    g = return_geometry(-1, -10.0, 1.0, -8.0, 1)          # contact on the server's half; rally 1 = no return in play
    assert math.isnan(g["contact_depth"]) and math.isnan(g["return_depth"])


def test_paired_differs_from_naive():
    # Unit A: many break points, low rate overall; unit B: few break points, high rate. Within each unit BP = other,
    # so the paired difference is 0 while the pooled one is negative (composition).
    df = pd.DataFrame({"u": ["A"] * 10 + ["B"] * 10, "bp": [True] * 8 + [False] * 2 + [True] * 2 + [False] * 8,
                       "x": [0.2] * 10 + [0.8] * 10})
    pu = unit_paired(df, ["u"], "bp", "x")
    assert pu["diff"].abs().max() == pytest.approx(0.0)
    pooled = df.loc[df.bp, "x"].mean() - df.loc[~df.bp, "x"].mean()
    assert pooled < -0.3


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_bp_returner.py first")
def test_output_file():
    d = json.loads(OUT.read_text())
    ck = d["meta"]["checks"]
    assert ck["bp_first_in_with_direction_4_1a"] == 8225 and ck["bp_first_in_with_direction_and_speed_4_2c"] == 8188
    assert OUT.stat().st_size < 5 * 1024 * 1024
    for r in d["results"]:
        if r["ci"][0] is not None:
            assert r["ci"][0] - 1e-9 <= r["diff"] <= r["ci"][1] + 1e-9
    modes = {(r["comparison"], r["perspective"], r["metric"], r["gender"]): set() for r in d["results"]}
    for r in d["results"]:
        modes[(r["comparison"], r["perspective"], r["metric"], r["gender"])].add(r["mode"])
    assert all(m == {"naive", "paired"} for m in modes.values())
