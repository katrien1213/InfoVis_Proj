"""S2: parse MCP shot strings (1st / 2nd columns) into one row per shot.

Coding rules follow the 'Instructions' tab of Data/raw/mcp/MatchChart 0.3.2.xlsm
(the official spec shipped with the data), not memory. Key rules used here:
  - Serve: optional lets 'c', direction 4 wide / 5 body / 6 T / 0 unknown, optional '+'
    (serve-and-volley), then a fault letter (n w d x g e !), or '*' ace, or '#' unreturnable.
  - Rally shot: type letter, optional modifiers (+ approach, - at net, = at baseline,
    ; net cord, ^ stop volley), direction 1/2/3 (0 unknown), and on the return a depth
    digit 7/8/9 (0 unknown). In the data, charters also add depth to later shots; accepted.
  - Ending: '*' winner; error type (n w d x ! e) then '@' unforced or '#' forced;
    forced errors may omit everything but the shot letter ("b#").
  - Whole-point codes: S (server won), R (returner won), P / Q point penalty against
    server / returner, V time violation (lost serve), trailing C = play stopped for a
    wrong challenge.
  - If '2nd' is filled, '1st' is a fault and the point is played from '2nd'.
rally_count follows MCP's convention: shots including the serve, excluding the error shot.

Outputs: Data/interim/shots.parquet (one row per shot, incl. faulted first serves)
         Data/interim/points_parsed.parquet (one row per point)
Run: python src/mcp_parser.py [--ids id1,id2]
"""
from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
RAW = ROOT / "Data" / "raw"
SHARED = ROOT / "Data" / "processed" / "shared"

# shot letter -> (category, side)
SHOT_TYPES = {
    "f": ("groundstroke", "fh"), "b": ("groundstroke", "bh"),
    "r": ("slice", "fh"), "s": ("slice", "bh"),
    "v": ("volley", "fh"), "z": ("volley", "bh"),
    "o": ("overhead", "fh"), "p": ("overhead", "bh"),
    "u": ("drop", "fh"), "y": ("drop", "bh"),
    "l": ("lob", "fh"), "m": ("lob", "bh"),
    "h": ("half_volley", "fh"), "i": ("half_volley", "bh"),
    "j": ("swinging_volley", "fh"), "k": ("swinging_volley", "bh"),
    "t": ("trick", None), "q": ("unknown", None),
}
SERVE_DIR = {"4": "wide", "5": "body", "6": "T", "0": "unknown"}
FAULT_TYPES = set("nwdxge!")
ERROR_TYPES = set("nwdx!e")
MODIFIERS = set("+-=;^")

SERVE_RE = re.compile(r"(?P<lets>c*)(?P<dir>[0456])?(?P<mods>[+;]*)(?P<rest>.*)$")
SHOT_RE = re.compile(
    r"(?P<type>[fbrsvzopuylmhijktq])(?P<mods1>[+\-=;^!]*)(?P<dir>[0-3])?(?P<depth>[0789])?(?P<mods2>[+\-=;^]*)"
    r"(?P<err>[nwdx!e])?(?P<end>[*#@])?")


class ParseError(ValueError):
    pass


@dataclass
class Parsed:
    shots: list[dict] = field(default_factory=list)
    end: str = ""            # ace / unreturnable / winner / forced / unforced / double_fault / ...
    winner_role: str = ""    # 'server' or 'returner' (who won the point, per the code)


def _serve(code: str, serve_no: int) -> tuple[dict, str]:
    m = SERVE_RE.match(code)
    shot = {"shot_idx": 0, "serve_no": serve_no, "stroke": "serve", "category": "serve", "side": None,
            "direction": SERVE_DIR.get(m.group("dir") or "", None), "depth": None,
            "serve_and_volley": "+" in m.group("mods"), "approach": False, "net_pos": None,
            "net_cord": ";" in m.group("mods"), "outcome": "in_play", "error_type": None, "lets": len(m.group("lets"))}
    return shot, m.group("rest")


def parse_cell(code: str, serve_no: int, must_be_fault: bool = False) -> Parsed:
    """Parse one serve cell. must_be_fault: a '1st' cell that is followed by a '2nd'."""
    code = str(code).strip()
    out = Parsed()
    if code in ("S", "R"):
        out.end, out.winner_role = "point_awarded", ("server" if code == "S" else "returner")
        return out
    if code in ("P", "Q"):
        out.end, out.winner_role = "point_penalty", ("returner" if code == "P" else "server")
        return out
    if code == "V":  # time violation: serve lost, behaves like a fault
        out.shots.append({"shot_idx": 0, "serve_no": serve_no, "stroke": "serve", "category": "serve",
                          "outcome": "fault", "error_type": "time_violation"})
        out.end = "fault"
        return out

    shot, rest = _serve(code, serve_no)
    out.shots.append(shot)
    if rest[:1] in FAULT_TYPES:
        shot["outcome"], shot["error_type"] = "fault", rest[0]
        rest = rest[1:].lstrip(";+")  # net-cord / S&V markers sometimes follow the fault letter ('4x;')
        if rest:
            raise ParseError(f"text after serve fault: {code!r}")
        out.end = "fault"
        return out
    if must_be_fault:
        raise ParseError(f"1st serve not a fault although 2nd is filled: {code!r}")
    if rest[:1] == "*":
        shot["outcome"], out.end, out.winner_role = "ace", "ace", "server"
        if rest[1:]:
            raise ParseError(f"text after ace: {code!r}")
        return out
    if rest[:1] == "#":
        shot["outcome"], out.end, out.winner_role = "unreturnable", "unreturnable", "server"
        if rest[1:]:
            raise ParseError(f"text after unreturnable: {code!r}")
        return out

    idx = 0
    pos = 0
    while pos < len(rest):
        if rest[pos] == "C":  # play stopped for an incorrect challenge by the player who stopped
            if pos != len(rest) - 1:
                raise ParseError(f"'C' not at end: {code!r}")
            out.end = "challenge_stop"
            # The player who would hit next stopped play wrongly and loses the point.
            next_hitter_is_server = (idx + 1) % 2 == 0
            out.winner_role = "returner" if next_hitter_is_server else "server"
            return out
        m = SHOT_RE.match(rest, pos)
        if not m or m.end() == pos:
            raise ParseError(f"unparseable at {pos} ({rest[pos:]!r}) in {code!r}")
        idx += 1
        cat, side = SHOT_TYPES[m.group("type")]
        mods = m.group("mods1") + m.group("mods2")
        depth = m.group("depth")
        # The spec asks for depth on the return only, but recent charts add 7/8/9 to
        # rally shots too (e.g. '5f39b19*'). Digits 7-9 cannot be directions, so keep them.
        s = {"shot_idx": idx, "serve_no": serve_no, "stroke": m.group("type"), "category": cat, "side": side,
             "direction": m.group("dir"), "depth": depth, "serve_and_volley": False,
             "approach": "+" in mods, "net_pos": "net" if "-" in mods else "baseline" if "=" in mods else None,
             "net_cord": ";" in mods, "stop_volley": "^" in mods, "shank": "!" in mods, "outcome": "in_play",
             "error_type": m.group("err"), "lets": 0}
        # '!' is used both as a shank marker on a shot in play ('f!2') and as the error
        # type of a shanked error ('f!@'); in the second case it is the error type.
        if not s["error_type"] and "!" in mods and m.group("end") == "@":
            s["error_type"] = "!"
        out.shots.append(s)
        pos = m.end()
        end = m.group("end")
        hitter_is_server = idx % 2 == 0
        if end:
            if pos != len(rest):
                raise ParseError(f"text after point end: {code!r}")
            if end == "*":
                s["outcome"], out.end = "winner", "winner"
                out.winner_role = "server" if hitter_is_server else "returner"
            else:
                s["outcome"] = out.end = "forced" if end == "#" else "unforced"
                # The spec requires an error type on '@', but charters sometimes omit it;
                # the outcome is still unambiguous, so keep the point and mark the type unknown.
                if end == "@" and not s["error_type"]:
                    s["error_type"] = "unrecorded"
                out.winner_role = "returner" if hitter_is_server else "server"
            return out
        if m.group("err"):
            raise ParseError(f"error type without @/#: {code!r}")
    raise ParseError(f"point has no ending: {code!r}")


def parse_point(first: str, second: str | None) -> Parsed:
    """Combine 1st and 2nd cells into one point."""
    has_second = isinstance(second, str) and second.strip() != ""
    p1 = parse_cell(first, 1, must_be_fault=has_second)
    if not has_second:
        if p1.end == "fault":
            raise ParseError(f"1st is a fault but 2nd is empty: {first!r}")
        return p1
    if p1.end != "fault":  # e.g. 1st = 'S' while 2nd is also filled: inconsistent record
        raise ParseError(f"2nd filled but 1st is not a fault: {first!r} / {second!r}")
    p2 = parse_cell(second, 2)
    if p2.end == "fault":
        p2.end, p2.winner_role = "double_fault", "returner"
        p2.shots[0]["outcome"] = "double_fault"
    fault = p1.shots[0] | {"shot_idx": -1}  # faulted first serve is kept but sorts before the real point
    p2.shots = [fault] + p2.shots
    return p2


def rally_count(parsed: Parsed) -> int | None:
    """MCP convention: shots incl. the serve, excl. the error shot; double fault = 0."""
    if parsed.end in ("point_awarded", "point_penalty", "challenge_stop"):
        return None
    live = [s for s in parsed.shots if s["shot_idx"] >= 0]
    if parsed.end == "double_fault":
        return 0
    n = len(live)
    return n - 1 if parsed.end in ("forced", "unforced") else n


def parse_frame(pts: pd.DataFrame, matches: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    names = matches.set_index("match_id")[["player1", "player2"]]
    shot_rows, point_rows = [], []
    for r in pts.itertuples(index=False):
        svr = int(r.Svr)
        base = {"match_id": r.match_id, "Pt": int(r.Pt), "Svr": svr}
        try:
            parsed = parse_point(r.first, r.second)
            ok, err = True, ""
        except ParseError as e:
            parsed, ok, err = Parsed(), False, str(e)
        winner_role = parsed.winner_role
        pt_winner_code = (svr if winner_role == "server" else 3 - svr) if winner_role else None
        point_rows.append(base | {"parse_ok": ok, "parse_error": err, "end": parsed.end,
                                  "rally_count": rally_count(parsed) if ok else None,
                                  "n_shots": sum(s["shot_idx"] >= 0 for s in parsed.shots),
                                  "second_serve": isinstance(r.second, str) and r.second.strip() != "",
                                  "code_winner": pt_winner_code,
                                  "PtWinner": None if pd.isna(r.PtWinner) else int(r.PtWinner)})
        for s in parsed.shots:
            # Shot 0 (and the faulted 1st serve) is the server; then players alternate.
            k = max(s["shot_idx"], 0)
            hitter = svr if k % 2 == 0 else 3 - svr
            shot_rows.append(base | s | {"hitter": hitter, "hitter_name": names.loc[r.match_id, f"player{hitter}"]})
    return pd.DataFrame(shot_rows), pd.DataFrame(point_rows)


# ---------- validation against MCP stats tables ----------

def validate(shots: pd.DataFrame, points: pd.DataFrame, matches: pd.DataFrame) -> None:
    ids = set(matches["match_id"])
    ov = pd.concat([pd.read_csv(RAW / "mcp" / f"charting-{g}-stats-Overview.csv") for g in "mw"])
    ov = ov.loc[ov["match_id"].isin(ids) & (ov["set"] == "Total")]
    # Overview rows are per player name; map name -> player number via matches.
    pn = matches.melt(id_vars="match_id", value_vars=["player1", "player2"], var_name="p", value_name="player")
    pn["hitter"] = pn["p"].str[-1].astype(int)
    ov = ov.merge(pn[["match_id", "player", "hitter"]], on=["match_id", "player"], how="left")

    live = shots.loc[shots["shot_idx"] >= 0]
    agg = live.groupby(["match_id", "hitter"]).agg(
        p_rally_winners=("outcome", lambda s: (s == "winner").sum()),
        p_aces=("outcome", lambda s: (s == "ace").sum()),
        p_unret=("outcome", lambda s: (s == "unreturnable").sum()),
        p_unforced=("outcome", lambda s: (s == "unforced").sum())).reset_index()
    cmp_ = ov.merge(agg, on=["match_id", "hitter"], how="left").fillna({"p_rally_winners": 0, "p_aces": 0, "p_unret": 0, "p_unforced": 0})
    # Which definition of Overview 'winners' do we reproduce? Report both, don't assume.
    cmp_["p_winners"] = cmp_["p_rally_winners"] + cmp_["p_aces"] + cmp_["p_unret"]
    w_all = (cmp_["winners"] == cmp_["p_winners"]).mean()
    w_incl = (cmp_["winners"] == cmp_["p_rally_winners"] + cmp_["p_aces"]).mean()
    w_excl = (cmp_["winners"] == cmp_["p_rally_winners"]).mean()
    dfs = points.loc[points["end"] == "double_fault"].groupby(["match_id", "Svr"]).size().rename("p_dfs").reset_index()
    cmp_ = cmp_.merge(dfs.rename(columns={"Svr": "hitter"}), on=["match_id", "hitter"], how="left").fillna({"p_dfs": 0})
    uf = (cmp_["unforced"] == cmp_["p_unforced"]).mean()
    uf_df = (cmp_["unforced"] == cmp_["p_unforced"] + cmp_["p_dfs"]).mean()
    print(f"Overview player-match rows: {len(cmp_)} (unmapped names {int(cmp_['hitter'].isna().sum())})")
    print(f"winners exact agreement: rally+aces+unreturnable {w_all:.1%}; rally+aces {w_incl:.1%}; rally only {w_excl:.1%}")
    print(f"unforced exact agreement: rally only {uf:.1%}, incl. double faults {uf_df:.1%}")
    # Points we could not parse explain some gaps; count agreement within ±2 too.
    close = ((cmp_["winners"] - cmp_["p_winners"]).abs() <= 2).mean()
    print(f"winners (rally+aces+unreturnable) within ±2: {close:.1%}")
    unp = points.loc[~points["parse_ok"]].groupby("match_id").size().rename("unparsed")
    cmp_ = cmp_.join(unp, on="match_id").fillna({"unparsed": 0})
    clean = cmp_.loc[cmp_["unparsed"] == 0]
    print(f"in matches with no unparsed points ({len(clean)} player-rows): winners exact "
          f"{(clean['winners'] == clean['p_winners']).mean():.1%}, unforced exact "
          f"{(clean['unforced'] == clean['p_unforced'] + clean['p_dfs']).mean():.1%}")
    bad = cmp_.loc[(cmp_["winners"] != cmp_["p_winners"])
                   | (cmp_["unforced"] != cmp_["p_unforced"] + cmp_["p_dfs"])]
    bad.to_csv(INTERIM / "s2_overview_mismatch.csv", index=False)
    print(f"player-match rows disagreeing on winners or unforced: {len(bad)} -> Data/interim/s2_overview_mismatch.csv")

    # Rally bins vs stats-Rally (bins 1-3, 4-6, 7-9, 10 = 10+).
    rl = pd.concat([pd.read_csv(RAW / "mcp" / f"charting-{g}-stats-Rally.csv") for g in "mw"])
    rl = rl.loc[rl["match_id"].isin(ids) & rl["row"].isin(["1-3", "4-6", "7-9", "10"])]
    ours = points.dropna(subset=["rally_count"]).copy()
    # stats-Rally puts double faults (rally_count 0) in its 1-3 bin; do the same to compare.
    ours["row"] = pd.cut(ours["rally_count"], [-1, 3, 6, 9, 10_000], labels=["1-3", "4-6", "7-9", "10"]).astype(str)
    ours = ours.groupby(["match_id", "row"]).size().rename("ours").reset_index()
    rb = rl.groupby("row")["pts"].sum()
    ob = ours.groupby("row")["ours"].sum()
    print("rally bins, stats-Rally vs parsed (all M matches):")
    for b in ["1-3", "4-6", "7-9", "10"]:
        print(f"  {b:>4}: {rb.get(b, 0):>7,} vs {ob.get(b, 0):>7,}  diff {(ob.get(b, 0) - rb.get(b, 0)) / max(rb.get(b, 1), 1):+.2%}")
    print(f"double faults (rally_count 0), counted in 1-3 as stats-Rally does: {int((points['rally_count'] == 0).sum()):,}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ids", default=None)
    args = ap.parse_args()
    pts = pd.read_parquet(INTERIM / "mcp_points_M.parquet")
    matches = pd.read_csv(SHARED / "matches_mcp.csv")
    if args.ids:
        ids = args.ids.split(",")
        pts, matches = pts.loc[pts["match_id"].isin(ids)], matches.loc[matches["match_id"].isin(ids)]
    # '1st'/'2nd' are not valid attribute names for itertuples.
    pts = pts.rename(columns={"1st": "first", "2nd": "second"})
    pts = pts[["match_id", "Pt", "Svr", "PtWinner", "first", "second"]].sort_values(["match_id", "Pt"])
    shots, points = parse_frame(pts, matches)
    suffix = "_subset" if args.ids else ""
    shots.to_parquet(INTERIM / f"shots{suffix}.parquet", index=False)
    points.to_parquet(INTERIM / f"points_parsed{suffix}.parquet", index=False)

    print("=== S2 verification report ===")
    n = len(points)
    fail = points.loc[~points["parse_ok"]]
    print(f"points {n:,} (expected 116,577 for full M); shots {len(shots):,}")
    print(f"unparseable points: {len(fail):,} ({len(fail) / n:.2%}; target < 1%)")
    fail.to_csv(INTERIM / f"s2_unparsed{suffix}.csv", index=False)
    if len(fail):
        print(fail["parse_error"].str.replace(r"'.*", "", regex=True).value_counts().head(8).to_string())
        print("examples:\n" + fail["parse_error"].head(8).to_string(index=False))
    chk = points.dropna(subset=["code_winner", "PtWinner"])
    print(f"point winner from code == PtWinner: {(chk['code_winner'] == chk['PtWinner']).mean():.2%} of {len(chk):,}")
    print(f"end types: {points['end'].value_counts().to_dict()}")
    print(f"missing direction among rally shots: {shots.loc[shots['shot_idx'] > 0, 'direction'].isna().mean():.1%}")
    validate(shots, points, matches)
    return 0


if __name__ == "__main__":
    sys.exit(main())
