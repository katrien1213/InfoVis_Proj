"""2.1b data: who wins short and long rallies — the server or the returner? (sample M)

Source: MCP stats-Rally. Meaning of the suffixed rows, established by reconciliation with the
S2 point parse (re-checked below, not assumed):
  '1-3-1' … '10-2' = points in that bin served by player 1 / player 2 (player 1 served first);
  in those rows `server` names that row's server and `pl1_won` = points won by that server.
Bins 1-3 / 4-6 / 7-9 / 10 (= 10+) sum to Total; double faults count in 1-3.
Server and returner rates describe the same points (they add to 1). 95% CIs: match-level cluster
bootstrap (src/cluster_boot.py); the earlier Wilson bounds are kept as *_ci_*_wilson.

Parity caveat (found while building this figure): with MCP's rally length (incl. the serve, excl.
the error shot) the last counted shot always belongs to the point winner, so every odd length is a
server point and every even length a returner point. The server rate in an MCP bin is therefore the
share of odd lengths in it (1-3 and 7-9 have two odd lengths, 4-6 has two even). To answer the
question without that artifact we also output **balanced bins** from the S2 parse, each pairing one
odd and one even length (0–2 incl. double faults, 3–4, 5–6, 7–8, 9–10, 11+): within a stage of the
rally, does the server's or the returner's shot finish it? And `by_length`: points per exact length.

Output: Data/processed/ch2/rally_win_by_role.json (+ .md)
Run:    python src/ch2_rally_win_by_role.py           (full sample)
        python src/ch2_rally_win_by_role.py --trial   (3 matches, output to Data/interim/trial/)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402
from cluster_boot import METHOD as BOOT_METHOD, ratio_ci  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch2" / "rally_win_by_role.json"
TRIAL = "--trial" in sys.argv
if TRIAL:   # dry run on 3 matches before the full run (CLAUDE.md)
    OUT = INTERIM / "trial" / "rally_win_by_role.json"

TABLE_BINS = ["1-3", "4-6", "7-9", "10"]
LABEL = {"1-3": "1–3", "4-6": "4–6", "7-9": "7–9", "10": "10+"}
MASK_N = 30
BALANCED = [("0–2", 0, 2), ("3–4", 3, 4), ("5–6", 5, 6), ("7–8", 7, 8), ("9–10", 9, 10), ("11+", 11, 10_000)]
MAX_EXACT = 20


def split_row(row: str) -> tuple[str, int] | None:
    """'10-2' -> ('10', 2); '1-3-1' -> ('1-3', 1); plain bins and Total -> None."""
    for b in TABLE_BINS:
        for k in (1, 2):
            if row == f"{b}-{k}":
                return b, k
    return None


def server_rows(rally: pd.DataFrame) -> pd.DataFrame:
    """One row per (match, bin, serving player) with points and points won by the server."""
    parts = rally["row"].map(split_row)
    r = rally.loc[parts.notna()].copy()
    r["bin"] = [p[0] for p in parts.dropna()]
    r["serving_player"] = [p[1] for p in parts.dropna()]
    r["server_won"] = r["pl1_won"]           # in suffixed rows pl1 = that row's server (see module doc)
    r["returner_won"] = r["pts"] - r["pl1_won"]
    return r[["match_id", "bin", "serving_player", "server", "returner", "pts", "server_won", "returner_won"]]


def _aligned_equal(a: pd.Series, b: pd.Series) -> float:
    """Share of index keys where two Series agree (aligned on the index, missing = disagree)."""
    a, b = a.align(b, join="outer")
    return float((a == b).mean())


def reconcile(rally: pd.DataFrame, srv: pd.DataFrame) -> dict:
    """Recompute the evidence for the row meanings from the S2 point parse."""
    p = pd.read_parquet(INTERIM / "points_parsed.parquet").dropna(subset=["rally_count"])
    p["bin"] = pd.cut(p["rally_count"], [-1, 3, 6, 9, np.inf], labels=TABLE_BINS).astype(str)
    p["server_won"] = p["PtWinner"] == p["Svr"]
    ours = p.groupby(["match_id", "bin", "Svr"]).agg(pts=("Pt", "size"), won=("server_won", "sum"),
                                                     p1_won=("PtWinner", lambda s: int((s == 1).sum()))).reset_index()
    j = srv.merge(ours, left_on=["match_id", "bin", "serving_player"], right_on=["match_id", "bin", "Svr"], how="inner")
    p2 = p.assign(serve_no=np.where(p["second_serve"], 2, 1)).groupby(["match_id", "bin", "serve_no"]).size().rename("alt").reset_index()
    alt = srv.merge(p2, left_on=["match_id", "bin", "serving_player"], right_on=["match_id", "bin", "serve_no"], how="inner")
    bins = rally.loc[rally["row"].isin(TABLE_BINS)]
    tot = rally.loc[rally["row"] == "Total"].set_index("match_id")["pts"]
    sub = srv.groupby(["match_id", "bin"])["pts"].sum()
    plain = bins.set_index(["match_id", "row"])["pts"].rename_axis(["match_id", "bin"])
    return {
        "suffix_is_server_exact": round(float((j["pts_x"] == j["pts_y"]).mean()), 4),
        "suffix_is_server_within_1": round(float(((j["pts_x"] - j["pts_y"]).abs() <= 1).mean()), 4),
        "suffix_is_first_second_serve_exact": round(float((alt["pts"] == alt["alt"]).mean()), 4),
        "pl1_won_is_row_server_exact": round(float((j["server_won"] == j["won"]).mean()), 4),
        "pl1_won_is_player1_exact": round(float((j["server_won"] == j["p1_won"]).mean()), 4),
        "bins_sum_to_total": round(float(_aligned_equal(bins.groupby("match_id")["pts"].sum(), tot)), 4),
        "suffix_rows_sum_to_bin": round(float(_aligned_equal(sub, plain)), 4),
    }


def rate_cell(base: dict, k_obs, n_obs, matches) -> dict:
    """Server / returner rates with a match-level cluster bootstrap CI (fix.md ④); Wilson kept as *_wilson.

    k_obs, n_obs, matches: per-row server points won, points, and match id (rows = points or table rows).
    The returner interval is the mirror of the server interval (same points, rates add to 1).
    """
    k_obs = np.asarray(k_obs, dtype=float)
    n_obs = np.broadcast_to(np.asarray(n_obs, dtype=float), k_obs.shape)   # scalar 1.0 = one point per row
    n, k = int(round(n_obs.sum())), int(round(k_obs.sum()))
    slo, shi = wilson(k, n)
    rlo, rhi = wilson(n - k, n)
    blo, bhi = ratio_ci(k_obs, n_obs, matches) if n else (None, None)
    r4 = lambda v: round(v, 4) if v is not None else None
    return base | {"n": n, "server_won": k, "server_rate": round(k / n, 4) if n else None,
                   "server_ci_low": r4(blo), "server_ci_high": r4(bhi),
                   "returner_rate": round((n - k) / n, 4) if n else None,
                   "returner_ci_low": r4(1 - bhi) if n else None, "returner_ci_high": r4(1 - blo) if n else None,
                   "server_ci_low_wilson": round(slo, 4) if n else None, "server_ci_high_wilson": round(shi, 4) if n else None,
                   "returner_ci_low_wilson": round(rlo, 4) if n else None, "returner_ci_high_wilson": round(rhi, 4) if n else None,
                   "masked": n < MASK_N}


def parsed_points(m: pd.DataFrame) -> pd.DataFrame:
    p = pd.read_parquet(INTERIM / "points_parsed.parquet").dropna(subset=["rally_count"])
    p = p.merge(m[["match_id", "gender", "surface"]], on="match_id")
    p["server_won"] = p["PtWinner"] == p["Svr"]
    return p


def balanced_and_exact(p: pd.DataFrame) -> tuple[list[dict], list[dict]]:
    balanced, exact = [], []
    for g in ("all", "M", "W"):
        for s in ("all", "Hard", "Clay", "Grass"):
            f = p.loc[((p["gender"] == g) | (g == "all")) & ((p["surface"] == s) | (s == "all"))]
            total = len(f)
            for label, lo, hi in BALANCED:
                part = f.loc[f["rally_count"].between(lo, hi)]
                balanced.append(rate_cell({"gender": g, "surface": s, "bin": label,
                                           "share_of_points": round(len(part) / total, 4) if total else None},
                                          part["server_won"].astype(float), 1.0, part["match_id"]))
            length = f["rally_count"].clip(upper=MAX_EXACT + 1).astype(int)
            for L, grp in f.groupby(length):
                exact.append({"gender": g, "surface": s, "length": int(L), "label": f"{MAX_EXACT + 1}+" if L > MAX_EXACT else str(L),
                              "n": int(len(grp)), "server_won": int(grp["server_won"].sum())})
    return balanced, exact


def main() -> int:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    ids = set(m["match_id"])
    rally = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-Rally.csv") for g in "mw"])
    if TRIAL:
        ids = set(sorted(ids)[:3])
        OUT.parent.mkdir(parents=True, exist_ok=True)
    rally = rally.loc[rally["match_id"].isin(ids)]
    srv = server_rows(rally).merge(m[["match_id", "gender", "surface"]], on="match_id")
    checks = reconcile(rally, srv)

    cells = []
    for g in ("all", "M", "W"):
        for s in ("all", "Hard", "Clay", "Grass"):
            facet = srv.loc[((srv["gender"] == g) | (g == "all")) & ((srv["surface"] == s) | (s == "all"))]
            total = int(facet["pts"].sum())
            for b in TABLE_BINS:
                part = facet.loc[facet["bin"] == b]
                n = int(part["pts"].sum())
                # Same field order as before; rate_cell adds the bootstrap CI and the *_wilson bounds.
                cells.append(rate_cell({"gender": g, "surface": s, "bin": LABEL[b],
                                        "share_of_points": round(n / total, 4) if total else None},
                                       part["server_won"].to_numpy(float), part["pts"].to_numpy(float), part["match_id"]))

    p = parsed_points(m.loc[m["match_id"].isin(ids)])
    balanced, exact = balanced_and_exact(p)
    odd = p.loc[(p["rally_count"] % 2 == 1) & (p["rally_count"] <= MAX_EXACT), "server_won"].mean()
    even = p.loc[(p["rally_count"] % 2 == 0) & (p["rally_count"] <= MAX_EXACT), "server_won"].mean()
    bz = {(x["gender"], x["surface"], x["bin"]): x for x in balanced}
    summary = (f"Pairing each odd rally length with the next even one, the server finished {bz[('all', 'all', '0–2')]['server_rate']:.0%} "
               f"of points decided by the serve or return, {bz[('all', 'all', '3–4')]['server_rate']:.0%} at the 3rd–4th shot "
               f"and {bz[('all', 'all', '11+')]['server_rate']:.0%} of rallies of 11 shots or more. (MCP's own bins zigzag "
               f"because odd lengths always go to the server.)")
    # Sanity check against Overview: serve points won over all serve points.
    ov = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-Overview.csv") for g in "mw"])
    ov = ov.loc[ov["match_id"].isin(ids) & (ov["set"] == "Total")]
    ov_rate = (ov["first_won"].sum() + ov["second_won"].sum()) / ov["serve_pts"].sum()
    rally_rate = srv["server_won"].sum() / srv["pts"].sum()

    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(srv["match_id"].nunique()), "points": int(srv["pts"].sum()),
                 "row_meaning": "Rally-table rows suffixed -1/-2 = points served by player 1/2; pl1_won in those rows = "
                                "points won by that server (established by reconciliation with the parsed points)",
                 "rally_definition": "MCP rally length (shots incl. the serve, excl. the error shot); double faults in 1–3",
                 "ci_method": BOOT_METHOD,
                 "ci_method_wilson": "*_wilson fields: Wilson 95% on pooled points (before the switch to the match bootstrap)",
                 "reconciliation": checks, "generated_by": "src/ch2_rally_win_by_role.py"},
        "bins": [LABEL[b] for b in TABLE_BINS],
        "cells": cells,
        "balanced_bins": [b[0] for b in BALANCED],
        "balanced": balanced,
        "by_length": exact,
        "parity": {"server_rate_odd_lengths": round(float(odd), 4), "server_rate_even_lengths": round(float(even), 4),
                   "note": "lengths 1–20; with MCP's convention the last counted shot belongs to the point winner"},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1))

    print("=== 2.1b rally win by role verification report ===")
    print(f"matches {srv['match_id'].nunique()}, points {srv['pts'].sum():,}")
    for k, v in checks.items():
        print(f"  {k}: {v:.1%}")
    print(f"server win rate: Rally table {rally_rate:.2%} vs Overview serve points {ov_rate:.2%}")
    df = pd.DataFrame(cells)
    print("n and server rate (all surfaces):")
    print(df.loc[df["surface"] == "all"].pivot(index="bin", columns="gender", values=["n", "server_rate"]).to_string())
    print(f"masked cells: {int(df['masked'].sum())} of {len(df)}")
    print(f"parity: server won {odd:.2%} of odd-length and {even:.2%} of even-length points (lengths <= {MAX_EXACT})")
    bdf = pd.DataFrame(balanced)
    print("balanced bins (all/all):")
    print(bdf.loc[(bdf.gender == "all") & (bdf.surface == "all"), ["bin", "n", "server_rate", "server_ci_low_wilson", "server_ci_high_wilson",
                                                                  "server_ci_low", "server_ci_high"]].to_string(index=False))
    print(f"balanced masked: {int(bdf['masked'].sum())}; parsed points used {len(p):,}")
    print("summary:", summary)
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
