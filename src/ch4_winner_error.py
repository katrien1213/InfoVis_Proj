"""4.1b data: does the balance of winners and unforced errors shift on key points? (sample M)

Ratio = winners / unforced errors, per role (serving or returning) and score situation, pooled over
player-matches in a cell. CI: Wilson 95% on the share p = W / (W + U), mapped to the ratio by
p / (1 - p); the map is monotone, so the interval carries over exactly.

Checked against the data before writing this (see the .md):
- KeyPointsServe rows BP / GP / Deuce / STotal: STotal = BP + GP + Deuce exactly, so it is the sum of
  key points, not all service points. "Regular" is therefore taken from the point-by-point parse
  (every service point that is not a break point), and STotal - BP is kept as "other key points".
- svc_winners = unreturned serves that are not aces (unreturnable + forced return errors); aces are a
  separate column and are added to the server's winners. unforced excludes double faults.
- KeyPointsReturn rows BPO / GPF / DeuceR / RTotal hold the returner's own winners and errors.
- TbSet is True on every point (a format flag): a tiebreak is Gm1 = Gm2 = 6. Pts is server-first.
  Slam final sets use a 10-point tiebreak; Tour Finals tiebreaks go to 7.

Versions (both in the JSON):
  table    break_point and other_key (STotal - BP / RTotal - BPO) from the KeyPoints tables
  derived  regular, break_point, game_point, set_point, tiebreak_key from the point parse

Output: Data/processed/ch4/winner_error_ratio.json (+ .md)
Run:    python src/ch4_winner_error.py            (full)
        python src/ch4_winner_error.py --dry 3    (3 case matches, report only, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch4" / "winner_error_ratio.json"

TIERS = ["Top 10", "11–50", "51–100", ">100"]
GENDERS = ["all", "M", "W"]
ROLES = ["serve", "return"]
DERIVED = ["regular", "break_point", "game_point", "set_point", "tiebreak_key"]
TABLE = ["break_point", "other_key"]
MASK_N = 30
GAME_SCORES = {"0", "15", "30"}


def tier_of(rank: float) -> str | None:
    if pd.isna(rank):
        return None
    return TIERS[0] if rank <= 10 else TIERS[1] if rank <= 50 else TIERS[2] if rank <= 100 else TIERS[3]


# ---------- score situations ----------

def _wins_next_game(me: str, other: str) -> bool:
    return (me == "40" and other in GAME_SCORES) or me == "AD"


def _wins_next_tb(me: int, other: int, to: int) -> bool:
    return me + 1 >= to and me + 1 - other >= 2


def score_situation(sets_s: int, sets_r: int, gm_s: int, gm_r: int, pts: str, best_of: int, final_tb_to: int) -> dict:
    """Flags for one point, all from the server's side (s) and the returner's side (r), scores before the point.

    `pts` is server-first ("30-40", or "8-9" in a tiebreak). Flags are not exclusive; set_point and
    match_point hold for either player. The final-set tiebreak length is a parameter because it differs
    by event (10 at the Slams, 7 at the Tour Finals)."""
    s, r = str(pts).split("-")
    tiebreak = gm_s == 6 and gm_r == 6
    if tiebreak:
        a, b = int(s), int(r)
        to = final_tb_to if sets_s + sets_r == best_of - 1 else 7
        srv_next, ret_next = _wins_next_tb(a, b, to), _wins_next_tb(b, a, to)
        srv_set, ret_set = srv_next, ret_next          # winning a tiebreak wins the set
        tb_key = min(a, b) >= to - 2                   # 5-5 (7-point) or 8-8 (10-point) onwards
    else:
        srv_next, ret_next = _wins_next_game(s, r), _wins_next_game(r, s)
        srv_set = srv_next and gm_s + 1 >= 6 and gm_s + 1 - gm_r >= 2
        ret_set = ret_next and gm_r + 1 >= 6 and gm_r + 1 - gm_s >= 2
        tb_key = False
    need = best_of // 2 + 1
    return {
        "tiebreak": tiebreak,
        "break_point": ret_next and not tiebreak,
        "game_point": srv_next and not tiebreak,
        "set_point": srv_set or ret_set,
        "match_point": (srv_set and sets_s + 1 == need) or (ret_set and sets_r + 1 == need),
        "tiebreak_key": tb_key,
        "regular": not (ret_next and not tiebreak),
    }


# ---------- point attribution ----------

def attribute(end: str, rally_count: float, server_won: bool) -> dict:
    """Winners (W) and unforced errors (U) for server and returner on one point, following MCP's tables.

    Server winners = ace + unreturnable serve + forced error on the return (MCP svc_winners) + rally
    winners. Double faults are not unforced errors (MCP counts them separately). Who won the point comes
    from PtWinner, never from player order."""
    forced_return = end == "forced" and rally_count == 1 and server_won
    w_s = end in ("ace", "unreturnable") or forced_return or (end == "winner" and server_won)
    w_r = end == "winner" and not server_won
    return {"w_s": int(w_s), "u_s": int(end == "unforced" and not server_won),
            "w_r": int(w_r), "u_r": int(end == "unforced" and server_won)}


def ratio_ci(w: int, u: int) -> dict:
    """W/U with a 95% CI from the Wilson interval on W / (W + U)."""
    n = w + u
    if n == 0:
        return {"ratio": None, "ci_low": None, "ci_high": None, "share": None}
    lo, hi = wilson(w, n)
    odds = lambda p: None if p >= 1 else round(p / (1 - p), 4)  # noqa: E731
    return {"ratio": round(w / u, 4) if u else None, "ci_low": odds(lo), "ci_high": odds(hi), "share": round(w / n, 4)}


# ---------- loading ----------

def load_matches() -> pd.DataFrame:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    return m[["match_id", "gender", "tournament", "round", "year", "best_of_mcp", "player1", "player2",
              "winner", "loser", "winner_rank", "loser_rank"]]


def player_tiers(m: pd.DataFrame) -> pd.DataFrame:
    """One row per (match, player) with the player's own rank tier, matched by name to winner/loser.

    Built from player1/player2 so matches not linked to Sackmann (mostly qualifying) stay in, unranked."""
    pt = pd.concat([m[["match_id", "player1"]].rename(columns={"player1": "player"}),
                    m[["match_id", "player2"]].rename(columns={"player2": "player"})])
    pt = pt.merge(m[["match_id", "winner", "loser", "winner_rank", "loser_rank"]], on="match_id")
    pt["rank"] = np.where(pt["player"] == pt["winner"], pt["winner_rank"],
                          np.where(pt["player"] == pt["loser"], pt["loser_rank"], np.nan))
    pt["tier"] = pt["rank"].map(tier_of)
    return pt[["match_id", "player", "rank", "tier"]]


def derived_counts(m: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Per point x role rows with W, U and situation flags, from the point parse."""
    mp = pd.read_parquet(INTERIM / "mcp_points_M.parquet",
                         columns=["match_id", "Pt", "Set1", "Set2", "Gm1", "Gm2", "Pts", "Svr", "PtWinner"])
    mp = mp.loc[mp["match_id"].isin(set(m["match_id"]))]
    pp = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "end", "rally_count", "parse_ok"])
    d = mp.merge(pp, on=["match_id", "Pt"], how="left").merge(m, on="match_id", how="left")
    checks = {"points": len(d), "unparsed": int((~d["parse_ok"].fillna(False).astype(bool)).sum())}
    d = d.loc[d["parse_ok"].fillna(False).astype(bool)].copy()

    s1 = d["Svr"] == 1
    d["server"] = np.where(s1, d["player1"], d["player2"])
    d["returner"] = np.where(s1, d["player2"], d["player1"])
    final_tb = np.where(d["tournament"].str.contains("Finals"), 7, 10)
    flags = [score_situation(int(a if v else b), int(b if v else a), int(g1 if v else g2), int(g2 if v else g1), p, int(bo), int(tb))
             for v, a, b, g1, g2, p, bo, tb in zip(s1, d["Set1"], d["Set2"], d["Gm1"], d["Gm2"], d["Pts"], d["best_of_mcp"], final_tb)]
    d = pd.concat([d.reset_index(drop=True), pd.DataFrame(flags)], axis=1)
    won = (d["PtWinner"] == d["Svr"]).to_numpy()
    att = pd.DataFrame([attribute(e, rc, w) for e, rc, w in zip(d["end"], d["rally_count"], won)])
    d = pd.concat([d, att], axis=1)
    checks["set_end_flagged"] = set_end_check(d)

    keep = ["match_id", "gender"] + DERIVED + ["match_point"]
    srv = d[keep].assign(player=d["server"], role="serve", w=d["w_s"], u=d["u_s"])
    ret = d[keep].assign(player=d["returner"], role="return", w=d["w_r"], u=d["u_r"])
    return pd.concat([srv, ret], ignore_index=True), checks


def set_end_check(d: pd.DataFrame) -> float:
    """Share of set-ending points flagged as set points: a test of the set-point logic on real scores."""
    d = d.sort_values(["match_id", "Pt"])
    nxt = d.groupby("match_id")[["Set1", "Set2"]].shift(-1)
    ends = (nxt["Set1"] != d["Set1"]) | (nxt["Set2"] != d["Set2"])
    ends = ends & nxt["Set1"].notna()
    return round(float(d.loc[ends, "set_point"].mean()), 4) if ends.any() else float("nan")


def table_counts(m: pd.DataFrame) -> pd.DataFrame:
    """Per player-match x role rows for BP and other key points, from the KeyPoints tables."""
    ids = set(m["match_id"])

    def rd(table: str) -> pd.DataFrame:
        x = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-{table}.csv") for g in "mw"])
        return x.loc[x["match_id"].isin(ids)]

    ks, kr = rd("KeyPointsServe"), rd("KeyPointsReturn")
    ks = ks.assign(w=ks["aces"] + ks["svc_winners"] + ks["rally_winners"], u=ks["unforced"])
    kr = kr.assign(w=kr["rally_winners"], u=kr["unforced"])
    out = []
    for tab, role, bp, total in ((ks, "serve", "BP", "STotal"), (kr, "return", "BPO", "RTotal")):
        piv = tab.pivot_table(index=["match_id", "player"], columns="row", values=["pts", "w", "u"], aggfunc="sum")
        for situation, val in (("break_point", lambda c: piv[(c, bp)]), ("other_key", lambda c: piv[(c, total)] - piv[(c, bp)])):
            x = pd.DataFrame({"n": val("pts"), "w": val("w"), "u": val("u")}).reset_index()
            out.append(x.assign(role=role, situation=situation))
    return pd.concat(out, ignore_index=True).merge(m[["match_id", "gender"]], on="match_id")


# ---------- cells ----------

def make_cells(pm: pd.DataFrame, version: str, situations: list[str]) -> list[dict]:
    """pm: per player-match x role x situation rows with n, w, u, tier. Pooled cells per facet."""
    cells = []
    for g in GENDERS:
        for t in ["all"] + TIERS:
            for role in ROLES:
                for s in situations:
                    c = pm.loc[((pm["gender"] == g) | (g == "all")) & ((pm["tier"] == t) | (t == "all"))
                               & (pm["role"] == role) & (pm["situation"] == s)]
                    w, u, n = int(c["w"].sum()), int(c["u"].sum()), int(c["n"].sum())
                    cells.append({"version": version, "gender": g, "tier": t, "role": role, "situation": s,
                                  "n_points": n, "n_player_matches": int((c["n"] > 0).sum()), "winners": w, "unforced": u,
                                  **ratio_ci(w, u), "masked": n < MASK_N or w + u < MASK_N})
    return cells


def per_player_match(rows: pd.DataFrame) -> pd.DataFrame:
    """Point rows -> player-match x role x situation counts."""
    out = []
    for s in DERIVED:
        x = rows.loc[rows[s]].groupby(["match_id", "gender", "player", "role"], as_index=False).agg(
            n=("w", "size"), w=("w", "sum"), u=("u", "sum"))
        out.append(x.assign(situation=s))
    return pd.concat(out, ignore_index=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", type=int, default=0, help="run on N case matches, print the report, write nothing")
    args = ap.parse_args()

    m = load_matches()
    if args.dry:
        case = pd.read_csv(SHARED / "case_matches.csv")["match_id"].head(args.dry)
        m = m.loc[m["match_id"].isin(set(case))]
    tiers = player_tiers(m)[["match_id", "player", "tier"]]

    rows, checks = derived_counts(m)
    der = per_player_match(rows).merge(tiers, on=["match_id", "player"], how="left")
    tab = table_counts(m).merge(tiers, on=["match_id", "player"], how="left")

    cells = make_cells(der, "derived", DERIVED) + make_cells(tab, "table", TABLE)

    # Reconcile derived BP with the table BP per player-match and role.
    key = ["match_id", "player", "role"]
    rec = tab.loc[tab["situation"] == "break_point", key + ["n", "w", "u"]].merge(
        der.loc[der["situation"] == "break_point", key + ["n", "w", "u"]], on=key, how="left", suffixes=("_t", "_d")).fillna(0)
    agree = {c: round(float((rec[f"{c}_t"] == rec[f"{c}_d"]).mean()), 4) for c in ("n", "w", "u")}
    totals = {c: [int(rec[f"{c}_t"].sum()), int(rec[f"{c}_d"].sum())] for c in ("n", "w", "u")}

    pmatches = tiers.merge(m[["match_id", "gender"]], on="match_id")
    excluded = [{"gender": g, "player_matches": int(((pmatches["gender"] == g) | (g == "all")).sum()),
                 "unranked": int((((pmatches["gender"] == g) | (g == "all")) & pmatches["tier"].isna()).sum())} for g in GENDERS]

    get = lambda v, r, s, g="all": next(c for c in cells if c["version"] == v and c["gender"] == g and c["tier"] == "all"  # noqa: E731
                                        and c["role"] == r and c["situation"] == s)
    f = lambda c: f"{c['ratio']:.2f}" if c["ratio"] is not None else "—"  # noqa: E731
    summary = (f"In charted matches, servers hit {f(get('derived', 'serve', 'regular'))} winners per unforced error on "
               f"regular points and {f(get('derived', 'serve', 'break_point'))} on break points; returners "
               f"{f(get('derived', 'return', 'regular'))} and {f(get('derived', 'return', 'break_point'))}.")

    data = {
        "summary": summary,
        "meta": {
            "sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
            "matches": int(rows["match_id"].nunique()), "player_matches": int(len(pmatches)),
            "ratio": "winners / unforced errors, pooled over player-matches in the cell",
            "winners_serve": "aces + svc_winners (unreturned serves that are not aces) + rally winners",
            "winners_return": "rally winners (incl. return winners)",
            "unforced": "unforced errors; double faults excluded (MCP counts them separately)",
            "regular": "every service point that is not a break point (point parse)",
            "other_key": "KeyPoints STotal − BP (serve) / RTotal − BPO (return) = game points + deuce points",
            "set_point": "winning the point would win the set for either player (incl. match points)",
            "tiebreak_key": "tiebreak points from 5-5 (7-point) or 8-8 (10-point) onwards",
            "tiebreaks": "7 points; 10 in Slam final sets",
            "rank": "player's own ATP/WTA rank at the event (Sackmann, via matches_mcp)",
            "ci_method": "Wilson 95% on W/(W+U), mapped to W/U; ci_high null = unbounded",
            "masked_rule": f"n_points < {MASK_N} or winners + unforced < {MASK_N}",
            "checks": {**checks, "bp_agreement": agree, "bp_totals_table_vs_derived": totals},
            "generated_by": "src/ch4_winner_error.py",
        },
        "facets": {"gender": GENDERS, "tier": ["all"] + TIERS, "role": ROLES,
                   "situation": {"derived": DERIVED, "table": TABLE}},
        "cells": cells,
        "excluded": excluded,
    }

    print("=== 4.1b winner/error ratio verification report ===")
    print(f"matches {data['meta']['matches']}, player-matches {len(pmatches)}; points {checks['points']:,}, "
          f"unparsed {checks['unparsed']} ({checks['unparsed'] / max(1, checks['points']):.2%})")
    print(f"set-ending points flagged as set point: {checks['set_end_flagged']:.2%} (expect ~100%)")
    print(f"BP per player-match, table vs derived agreement: {agree}; pooled totals [table, derived]: {totals}")
    sit = rows.loc[rows["role"] == "serve", DERIVED + ["match_point"]].sum().astype(int).to_dict()
    print(f"service points per situation (flags overlap): {sit}")
    print(f"regular + break_point = all points: {sit['regular'] + sit['break_point'] == (rows['role'] == 'serve').sum()}")
    print(f"unranked player-matches: {excluded}")
    df = pd.DataFrame(cells)
    for v in ("derived", "table"):
        x = df.loc[(df["version"] == v) & (df["gender"] != "all") & (df["tier"] == "all")]
        print(f"[{v}] ratio by gender x role x situation (tier = all):")
        print(x.pivot_table(index=["gender", "role"], columns="situation", values="ratio").round(2).to_string())
    print("n_points (gender x tier, serve):")
    x = df.loc[(df["version"] == "derived") & (df["role"] == "serve") & (df["gender"] != "all")]
    print(x.pivot_table(index=["gender", "tier"], columns="situation", values="n_points").to_string())
    print(f"masked cells: {int(df['masked'].sum())} of {len(df)}; by version x situation:")
    print(df.loc[df["masked"]].groupby(["version", "situation"]).size().to_string())
    unmasked_gender = df.loc[df["masked"] & (df["gender"] != "all") & (df["tier"] != "all")]
    print(f"masked (gender x tier) cells: {unmasked_gender[['version', 'gender', 'tier', 'role', 'situation', 'n_points', 'winners', 'unforced']].values.tolist()}")
    print("summary:", summary)
    if args.dry:
        print("dry run: nothing written")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
