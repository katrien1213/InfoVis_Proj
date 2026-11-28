"""Tests for 4.3 panel (d) (src/ch4_dose_response.py)."""
from pathlib import Path
import json
import sys

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from ch4_dose_response import wls  # noqa: E402

OUT = ROOT / "Data" / "processed" / "ch4" / "he_bp_dose.json"


def test_wls_recovers_line_and_respects_weights():
    x = np.array([0.0, 1.0, 2.0, 3.0])
    assert wls(x, 2 + 3 * x, np.ones(4)) == pytest.approx([2, 3])
    # a heavily weighted point pulls the fit toward itself
    y = np.array([0.0, 0.0, 0.0, 10.0])
    assert wls(x, y, np.array([1, 1, 1, 100.0]))[1] > wls(x, y, np.ones(4))[1]


@pytest.mark.skipif(not OUT.exists(), reason="run src/ch4_dose_response.py first")
def test_output_consistency():
    d = json.loads(OUT.read_text())
    fa = d["fits"]["all"]
    assert fa["n_units"] == d["meta"]["paired_units_4_3c"] == len(d["units"])
    assert fa["slope_ci"][0] <= fa["slope_per_m"] <= fa["slope_ci"][1]
    assert sum(t["n_units"] for t in fa["thirds"]) == fa["n_units"]
    assert d["fits"]["M"]["n_units"] + d["fits"]["W"]["n_units"] == fa["n_units"]
    assert fa["significant"] == (fa["slope_ci"][0] > 0 or fa["slope_ci"][1] < 0)
