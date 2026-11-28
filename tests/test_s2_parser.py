"""Tests for src/mcp_parser.py, against the MatchChart 'Instructions' spec."""
from pathlib import Path
import sys

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from mcp_parser import ParseError, parse_cell, parse_point, rally_count  # noqa: E402

POINTS = ROOT / "Data" / "interim" / "points_parsed.parquet"


def test_task_example_forced_error():
    # wide serve, backhand return crosscourt short, bh drop, fh slice into the net (forced)
    p = parse_point("4b37y1r3n#", None)
    shots = p.shots
    assert [s["stroke"] for s in shots] == ["serve", "b", "y", "r"]
    assert shots[0]["direction"] == "wide"
    assert (shots[1]["direction"], shots[1]["depth"]) == ("3", "7")
    assert shots[3]["outcome"] == "forced" and shots[3]["error_type"] == "n"
    # shot 3 is hit by the returner, whose forced error gives the point to the server
    assert p.winner_role == "server"
    assert rally_count(p) == 3  # serve + return + drop; the error shot is not counted


def test_task_example_lob_winner():
    p = parse_point("5f18f1f1f3s3f-1l3*", None)
    shots = p.shots
    assert len(shots) == 8
    assert shots[6]["net_pos"] == "net"            # 'f-1' = forehand at the net
    assert shots[7]["category"] == "lob" and shots[7]["outcome"] == "winner"
    assert p.winner_role == "returner"             # shot 7 (odd) is the returner's
    assert rally_count(p) == 8


def test_ace_and_unreturnable_and_double_fault():
    assert parse_point("6*", None).end == "ace" and rally_count(parse_point("6*", None)) == 1
    assert parse_point("6#", None).winner_role == "server"
    df = parse_point("4n", "5d")
    assert df.end == "double_fault" and df.winner_role == "returner" and rally_count(df) == 0
    assert df.shots[0]["shot_idx"] == -1          # faulted first serve kept, before the point


def test_second_serve_point_and_lets():
    p = parse_point("cc4e", "4s39b3b1w@")
    assert p.shots[0]["outcome"] == "fault" and p.shots[0]["lets"] == 2
    assert p.shots[-1]["outcome"] == "unforced" and p.end == "unforced"


def test_whole_point_codes_and_challenge():
    assert parse_point("S", None).winner_role == "server"
    assert parse_point("R", None).winner_role == "returner"
    assert parse_point("P", None).winner_role == "returner"   # penalty against the server
    c = parse_point("6b29C", None)                             # server stops play wrongly
    assert c.end == "challenge_stop" and c.winner_role == "returner"


def test_real_data_variants():
    assert parse_point("5f39b19*", None).end == "winner"       # depth digit on a rally shot
    assert parse_point("5b28f2f!3n#", None).shots[3]["shank"]  # '!' as shank marker in play
    assert parse_point("4x;", "6*").end == "ace"              # net cord marker after the fault
    assert parse_point("6f2f2b@", None).shots[-1]["error_type"] == "unrecorded"


def test_inconsistent_records_raise():
    with pytest.raises(ParseError):
        parse_point("6*", "5*")       # 1st not a fault but 2nd filled
    with pytest.raises(ParseError):
        parse_point("4n", None)       # fault without a second serve
    with pytest.raises(ParseError):
        parse_cell("6f2", 1)          # rally with no ending


@pytest.mark.skipif(not POINTS.exists(), reason="run src/mcp_parser.py first")
def test_real_output_quality():
    p = pd.read_parquet(POINTS)
    assert len(p) == 116_577
    assert (~p["parse_ok"]).mean() < 0.01
    chk = p.dropna(subset=["code_winner", "PtWinner"])
    # A handful of charts miss a shot, so the implied winner flips; PtWinner stays authoritative.
    assert (chk["code_winner"] != chk["PtWinner"]).sum() <= 10
