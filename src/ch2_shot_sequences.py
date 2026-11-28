"""2.1c data: which shot sequences lead to winners? (sample M; Sankeys for sample C)

① Adjacency matrix of same-player "setup → finish" pairs: a player's shot k and the same
   player's next shot k+2 (the opponent's reply in between). Shots fall into 15 classes:
   Serve; {FH, BH} × {drive, slice} × {cross, mid, line}; Net (volleys, half/swinging
   volleys, overheads); Drop/lob/other (drops, lobs, trick, unknown, no direction).
   Direction (geometric, MCP's own convention, verified against stats-ShotDirection): MCP codes
   1/2/3 = to a right-hander's forehand side / middle / backhand side, i.e. absolute court sides.
   The hitter stands where the previous shot was sent. A ball is "line" only when it goes
   straight from a side corner (previous direction 1 or 3) to the facing side (the other code);
   2 is "mid"; everything else is "cross" (crosscourt or inside-out — both diagonal). Returns have
   no previous rally shot, so they use the hitter's hand: a right-hander's forehand to 1 or
   backhand to 3 is cross (mirrored for left-handers).
   Per (A, B): occurrences (any point), winners (B was a winner), conversion = winners /
   occurrences (95% CI: match-level cluster bootstrap, src/cluster_boot.py; the earlier Wilson
   bounds are kept as ci_*_wilson), share of all winners; masked if occurrences < 30.
② Sankey per case match: Serve → Return → 3rd → 4th → 5th+ (class of the last shot) →
   Winner / Forced error / Unforced error (double faults count as unforced, as MCP does).

Outputs: Data/processed/ch2/shot_adjacency.json (+ .md), sankey_<match_id>.json (+ .md each)
Run:     python src/ch2_shot_sequences.py           (full sample)
         python src/ch2_shot_sequences.py --trial   (3 matches, no Sankeys, output to Data/interim/trial/)
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import wilson  # noqa: E402
from cluster_boot import METHOD as BOOT_METHOD, percentile_ci, ratio_ci, ratio_ci_matrix, replicate_ratios  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch2"
TRIAL = "--trial" in sys.argv
if TRIAL:   # dry run on 3 matches before the full run (CLAUDE.md)
    OUT_DIR = INTERIM / "trial"

DIRS = ["cross", "mid", "line"]
CORE = [f"{side} {kind}{d}" for kind in ("", "slice ") for side in ("FH", "BH") for d in DIRS]
CLASSES = ["Serve"] + CORE + ["Net", "Drop/lob/other"]
NET = {"volley", "half_volley", "swinging_volley", "overhead"}
MASK_N, TOP_N = 30, 12
# Lift selection (fix.md 3.2, decided with the authors): headline cell needs >= 50 winners and a lift CI above 1;
# table triples need >= 20 winners (triples are rarer). Without a floor the top lifts are 2-of-49 flukes.
HEAD_MIN_WINNERS, TRIPLE_MIN_WINNERS, TOP_LIFT_N = 50, 20, 8
SANKEY_COLUMNS = ["Serve", "Return", "3rd shot", "4th shot", "5th+ (last shot)", "Outcome"]
TERMINAL = {"winner": "Winner", "ace": "Winner", "unreturnable": "Winner", "forced": "Forced error",
            "unforced": "Unforced error", "double_fault": "Unforced error"}


def relative_direction(side: str | None, code: str | None, hand: str | None, prev: str | None = None,
                       is_return: bool = False) -> str | None:
    """MCP court-side code -> cross / mid / line (see module doc)."""
    if code == "2":
        return "mid"
    if code not in ("1", "3"):
        return None
    if not is_return:
        # Hitter's corner = previous shot's direction; straight across only from a side corner.
        return "line" if prev in ("1", "3") and code != prev else "cross"
    if side not in ("fh", "bh") or hand not in ("R", "L"):
        return None
    to_fh_side = code == "1"                    # toward a right-hander's forehand side
    cross_for_righty = to_fh_side if side == "fh" else not to_fh_side
    cross = cross_for_righty if hand == "R" else not cross_for_righty
    return "cross" if cross else "line"


def shot_class(stroke: str, category: str, side: str | None, direction: str | None, hand: str | None,
               prev: str | None = None, is_return: bool = False) -> str:
    if stroke == "serve":
        return "Serve"
    if category in NET:
        return "Net"
    if category in ("groundstroke", "slice"):
        d = relative_direction(side, direction, hand, prev, is_return)
        if d is None:
            return "Drop/lob/other"
        kind = "" if category == "groundstroke" else "slice "
        return f"{side.upper()} {kind}{d}"
    return "Drop/lob/other"


def coarse_class(stroke: str, category: str) -> str:
    if stroke == "serve":
        return "Serve"
    if category == "groundstroke":
        return "FH" if stroke == "f" else "BH"
    if category == "slice":
        return "Slice"
    return "Net" if category in NET else "Drop/lob/other"


def load(m: pd.DataFrame) -> pd.DataFrame:
    """Live shots (faulted first serves dropped) with class, hand and facets."""
    raw = pd.concat([pd.read_csv(RAW / f"charting-{g}-matches.csv") for g in "mw"])
    hands = raw.loc[raw["match_id"].isin(m["match_id"]), ["match_id", "Pl 1 hand", "Pl 2 hand"]].drop_duplicates("match_id")
    s = pd.read_parquet(INTERIM / "shots.parquet", columns=["match_id", "Pt", "Svr", "shot_idx", "serve_no", "hitter",
                                                           "hitter_name", "stroke", "category", "side", "direction", "outcome"])
    s = s.loc[s["shot_idx"] >= 0].merge(hands, on="match_id", how="left")
    s["hand"] = np.where(s["hitter"] == 1, s["Pl 1 hand"], s["Pl 2 hand"])
    s = s.sort_values(["match_id", "Pt", "shot_idx"])
    s["prev_dir"] = s.groupby(["match_id", "Pt"])["direction"].shift(1)
    s["geo_dir"] = [relative_direction(sd, d, h, pv, i == 1) for sd, d, h, pv, i in
                    zip(s["side"], s["direction"], s["hand"], s["prev_dir"], s["shot_idx"])]
    s["cls"] = [shot_class(st, c, sd, d, h, pv, i == 1) for st, c, sd, d, h, pv, i in
                zip(s["stroke"], s["category"], s["side"], s["direction"], s["hand"], s["prev_dir"], s["shot_idx"])]
    s = s.merge(m[["match_id", "gender", "surface"]], on="match_id")
    return s.sort_values(["match_id", "Pt", "shot_idx"]).reset_index(drop=True)


def setup_finish_pairs(s: pd.DataFrame) -> pd.DataFrame:
    """(A = shot k, R = shot k+1, B = shot k+2) within a point; A and B share the hitter."""
    g = s.groupby(["match_id", "Pt"], sort=False)
    p = s.assign(R=g["cls"].shift(-1), B=g["cls"].shift(-2), B_idx=g["shot_idx"].shift(-2),
                 B_outcome=g["outcome"].shift(-2))
    p = p.loc[p["B_idx"] == p["shot_idx"] + 2]
    return pd.DataFrame({"match_id": p["match_id"], "gender": p["gender"], "surface": p["surface"],
                         "A": p["cls"], "R": p["R"], "B": p["B"], "winner": p["B_outcome"] == "winner"})


def adjacency(pairs: pd.DataFrame) -> tuple[list[dict], list[dict]]:
    cells, tops = [], []
    for g in ("all", "M", "W"):
        for srf in ("all", "Hard", "Clay", "Grass"):
            f = pairs.loc[((pairs["gender"] == g) | (g == "all")) & ((pairs["surface"] == srf) | (srf == "all"))]
            total_w = int(f["winner"].sum())
            agg = f.groupby(["A", "B"])["winner"].agg(n="size", winners="sum").reset_index()
            # Match × cell counts, so every cell's CI comes from the same resampled sets of matches.
            per = f.groupby(["match_id", "A", "B"])["winner"].agg(n="size", w="sum")
            N = per["n"].unstack(["A", "B"], fill_value=0)
            K = per["w"].unstack(["A", "B"], fill_value=0).reindex(columns=N.columns, fill_value=0)
            blo, bhi = ratio_ci_matrix(K.to_numpy(), N.to_numpy()) if len(N) else ([], [])
            boot = {col: (blo[j], bhi[j]) for j, col in enumerate(N.columns)}
            for r in agg.itertuples():
                lo, hi = wilson(int(r.winners), int(r.n))
                b_lo, b_hi = boot[(r.A, r.B)]
                cells.append({"gender": g, "surface": srf, "from": r.A, "to": r.B, "n": int(r.n), "winners": int(r.winners),
                              "conversion": round(r.winners / r.n, 4), "ci_low": round(float(b_lo), 4), "ci_high": round(float(b_hi), 4),
                              "ci_low_wilson": round(lo, 4), "ci_high_wilson": round(hi, 4),
                              "share_of_winners": round(r.winners / total_w, 4) if total_w else 0, "masked": r.n < MASK_N})
            if srf == "all":
                tri = f.groupby(["A", "R", "B"])["winner"].agg(n="size", winners="sum").reset_index()
                tri = tri.loc[tri["n"] >= MASK_N].sort_values("winners", ascending=False).head(TOP_N)
                facet_matches = f["match_id"].unique()
                for r in tri.itertuples():
                    lo, hi = wilson(int(r.winners), int(r.n))
                    # Resample all matches of the facet (matches without this sequence count as 0 of 0),
                    # exactly as the matrix cells above.
                    hit = f.loc[(f["A"] == r.A) & (f["R"] == r.R) & (f["B"] == r.B)].groupby("match_id")["winner"].agg(["size", "sum"])
                    hit = hit.reindex(facet_matches, fill_value=0)
                    b_lo, b_hi = ratio_ci(hit["sum"], hit["size"], hit.index)
                    tops.append({"gender": g, "setup": r.A, "reply": r.R, "finish": r.B, "n": int(r.n),
                                 "winners": int(r.winners), "conversion": round(r.winners / r.n, 4),
                                 "ci_low": round(b_lo, 4), "ci_high": round(b_hi, 4),
                                 "ci_low_wilson": round(lo, 4), "ci_high_wilson": round(hi, 4),
                                 "share_of_winners": round(r.winners / total_w, 4)})
    return cells, tops


def _lift_block(keys: list, per: pd.DataFrame, level_cols: list[str], col_keys: list | None = None) -> dict:
    """Lift = cell conversion / pooled conversion of the cell's finish column, with a match-bootstrap CI.

    `per` holds match × (key columns) counts n, w. Cells and their finish columns are resampled together
    (replicate_ratios: one draw for all of them), so each replicate's lift is cell ratio / column ratio.
    col_keys: the keys whose counts make up the columns (default: all keys). The triple table passes only the
    full pair rows, so the selected triples are not counted twice in their column.
    """
    N = per["n"].unstack(level_cols, fill_value=0)
    K = per["w"].unstack(level_cols, fill_value=0).reindex(columns=N.columns, fill_value=0)
    N, K = N.reindex(columns=keys, fill_value=0), K.reindex(columns=keys, fill_value=0)
    fin = [k[-1] for k in keys]
    cols = sorted(set(fin))
    src = keys if col_keys is None else col_keys
    Nc = pd.concat({c: N.loc[:, [k for k in src if k[-1] == c]].sum(axis=1) for c in cols}, axis=1)
    Kc = pd.concat({c: K.loc[:, [k for k in src if k[-1] == c]].sum(axis=1) for c in cols}, axis=1)
    reps = replicate_ratios(np.hstack([K.to_numpy(), Kc.to_numpy()]), np.hstack([N.to_numpy(), Nc.to_numpy()]))
    cell_r, col_r = reps[:, :len(keys)], reps[:, len(keys):]
    col_of = [cols.index(f) for f in fin]
    with np.errstate(invalid="ignore", divide="ignore"):
        lift_r = cell_r / col_r[:, col_of]
    lo, hi = percentile_ci(lift_r)
    col_conv = (Kc.sum() / Nc.sum()).to_dict()
    out = {}
    for j, k in enumerate(keys):
        n, w = N.iloc[:, j].sum(), K.iloc[:, j].sum()
        lift = (w / n) / col_conv[k[-1]] if n and col_conv[k[-1]] else np.nan
        out[k] = {"lift": lift, "lift_ci_low": lo[j], "lift_ci_high": hi[j]}
    return {"cells": out, "columns": col_conv, "column_n": Nc.sum().to_dict()}


def lift_tables(pairs: pd.DataFrame) -> tuple[dict, list[dict], list[dict], list[dict]]:
    """Per facet: lift for every setup → finish cell, the finish columns' conversion, the headline cell
    and (surface all) the highest-lift three-shot endings."""
    r4 = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 4)  # noqa: E731
    cell_lift, columns, headlines, top_lift = {}, [], [], []
    for g in ("all", "M", "W"):
        for srf in ("all", "Hard", "Clay", "Grass"):
            f = pairs.loc[((pairs["gender"] == g) | (g == "all")) & ((pairs["surface"] == srf) | (srf == "all"))]
            if f.empty:
                continue
            per = f.groupby(["match_id", "A", "B"])["winner"].agg(n="size", w="sum")
            agg = f.groupby(["A", "B"])["winner"].agg(n="size", winners="sum")
            blk = _lift_block(list(agg.index), per, ["A", "B"])
            for (a, b), v in blk["cells"].items():
                cell_lift[(g, srf, a, b)] = {k: r4(x) for k, x in v.items()}
            columns += [{"gender": g, "surface": srf, "to": c, "n": int(blk["column_n"][c]), "conversion": r4(v)}
                        for c, v in blk["columns"].items()]
            ok = [(k, v) for k, v in blk["cells"].items() if agg.loc[k, "winners"] >= HEAD_MIN_WINNERS
                  and agg.loc[k, "n"] >= MASK_N and v["lift_ci_low"] > 1]
            if ok:
                (a, b), v = max(ok, key=lambda kv: kv[1]["lift"])
                headlines.append({"gender": g, "surface": srf, "from": a, "to": b, "n": int(agg.loc[(a, b), "n"]),
                                  "winners": int(agg.loc[(a, b), "winners"]),
                                  "conversion": r4(agg.loc[(a, b), "winners"] / agg.loc[(a, b), "n"]),
                                  "column_conversion": r4(blk["columns"][b]), **{k: r4(x) for k, x in v.items()}})
            if srf != "all":
                continue
            tri = f.groupby(["A", "R", "B"])["winner"].agg(n="size", winners="sum")
            tri = tri.loc[(tri["n"] >= MASK_N) & (tri["winners"] >= TRIPLE_MIN_WINNERS)]
            per3 = f.loc[f.set_index(["A", "R", "B"]).index.isin(tri.index)].groupby(["match_id", "A", "R", "B"])["winner"].agg(n="size", w="sum")
            # Columns must be the full finish columns, not only the selected triples: add every pair as a
            # (A, "*", B) pseudo-triple so the column sums cover all shots finishing with B.
            allp = f.assign(R="*").groupby(["match_id", "A", "R", "B"])["winner"].agg(n="size", w="sum")
            pair_keys = list(allp.droplevel(0).index.unique())
            blk3 = _lift_block(list(tri.index) + pair_keys, pd.concat([per3, allp]), ["A", "R", "B"], col_keys=pair_keys)
            rows = []
            for k in tri.index:
                v = blk3["cells"][k]
                if not v["lift_ci_low"] > 1:
                    continue
                n, w = int(tri.loc[k, "n"]), int(tri.loc[k, "winners"])
                hit = f.loc[(f["A"] == k[0]) & (f["R"] == k[1]) & (f["B"] == k[2])].groupby("match_id")["winner"].agg(["size", "sum"])
                hit = hit.reindex(f["match_id"].unique(), fill_value=0)
                clo, chi = ratio_ci(hit["sum"], hit["size"], hit.index)
                rows.append({"gender": g, "setup": k[0], "reply": k[1], "finish": k[2], "n": n, "winners": w,
                             "conversion": r4(w / n), "ci_low": r4(clo), "ci_high": r4(chi),
                             "pair_n": int(agg.loc[(k[0], k[2]), "n"]), "column_conversion": r4(blk["columns"][k[2]]),
                             **{kk: r4(x) for kk, x in v.items()}})
            top_lift += sorted(rows, key=lambda r: -r["lift"])[:TOP_LIFT_N]
    return cell_lift, columns, headlines, top_lift


def sankey_for(match: pd.Series, s: pd.DataFrame, points: pd.DataFrame) -> tuple[dict, dict]:
    pts = points.loc[points["match_id"] == match.match_id].set_index("Pt")
    shots = s.loc[s["match_id"] == match.match_id]
    names = {1: match.player1, 2: match.player2}
    links = defaultdict(lambda: {"value": 0, "server_won": 0, "won_by": defaultdict(int)})
    excluded = 0
    by_pt = dict(tuple(shots.groupby("Pt")))
    for pt, p in pts.iterrows():
        grp = by_pt.get(pt)
        # Unparsed points have no shots; awarded/penalty/challenge points have no terminal.
        if grp is None or not p["parse_ok"] or p["end"] not in TERMINAL:
            excluded += 1
            continue
        grp = grp.sort_values("shot_idx")
        serve = grp.iloc[0]
        dirn = {"T": "T", "body": "Body", "wide": "Wide"}.get(serve["direction"], "dir. unknown")
        path = [f"Serve|{'2nd serve' if serve['serve_no'] == 2 else f'1st serve {dirn}'}"]
        rally = grp.iloc[1:]
        for col, i in zip(SANKEY_COLUMNS[1:4], range(min(len(rally), 3))):
            r = rally.iloc[i]
            path.append(f"{col}|{coarse_class(r['stroke'], r['category'])}")
        if len(rally) >= 4:
            last = rally.iloc[-1]
            path.append(f"{SANKEY_COLUMNS[4]}|{coarse_class(last['stroke'], last['category'])}")
        path.append(f"Outcome|{TERMINAL[p['end']]}")
        won = int(p["PtWinner"])
        for a, b in zip(path, path[1:]):
            link = links[(a, b)]
            link["value"] += 1
            link["server_won"] += int(won == p["Svr"])
            link["won_by"][names[won]] += 1
    node_ids = sorted({n for k in links for n in k}, key=lambda n: (SANKEY_COLUMNS.index(n.split("|")[0]), n))
    inflow, outflow = defaultdict(int), defaultdict(int)
    for (a, b), v in links.items():
        outflow[a] += v["value"]
        inflow[b] += v["value"]
    nodes = [{"id": n, "column": n.split("|")[0], "label": n.split("|")[1], "value": max(inflow[n], outflow[n])} for n in node_ids]
    out = {"match_id": match.match_id, "label": match.label, "role": match.role, "players": [match.player1, match.player2],
           "columns": SANKEY_COLUMNS, "points": int(sum(v for n, v in outflow.items() if n.startswith("Serve|"))),
           "excluded_points": excluded, "nodes": nodes,
           "links": [{"source": a, "target": b, "value": v["value"], "server_won": v["server_won"],
                      "won_by": dict(v["won_by"])} for (a, b), v in links.items()],
           "generated_by": "src/ch2_shot_sequences.py", "sample": "C (one match; no confidence intervals)"}
    check = {"conserved": all(inflow[n] == outflow[n] for n in node_ids
                               if not n.startswith("Serve|") and not n.startswith("Outcome|")),
             "points_in": out["points"], "points_out": sum(inflow[n] for n in node_ids if n.startswith("Outcome|"))}
    return out, check


def validate_directions(s: pd.DataFrame, m: pd.DataFrame) -> None:
    """Our geometric directions (rally shots, returns excluded) vs MCP stats-ShotDirection."""
    sd = pd.concat([pd.read_csv(RAW / f"charting-{g}-stats-ShotDirection.csv") for g in "mw"])
    sd = sd.loc[sd["match_id"].isin(m["match_id"]) & sd["row"].isin(["F", "B", "S"])]
    sd = sd.assign(cross=sd["crosscourt"] + sd["inside_out"], mid=sd["down_middle"], line=sd["down_the_line"] + sd["inside_in"])
    r = s.loc[(s["shot_idx"] >= 2) & s["geo_dir"].notna() & s["stroke"].isin(list("fbrs"))].copy()
    r["row"] = r["stroke"].map({"f": "F", "b": "B", "r": "S", "s": "S"})
    ours = r.groupby(["match_id", "hitter_name", "row", "geo_dir"]).size().unstack(fill_value=0).reset_index()
    j = sd.merge(ours.rename(columns={"hitter_name": "player"}), on=["match_id", "player", "row"], suffixes=("_mcp", ""))
    print("direction check vs MCP stats-ShotDirection (rally shots, returns excluded):")
    for row in ("F", "B", "S"):
        q = j.loc[j["row"] == row]
        tot = {k: (int(q[f"{k}_mcp"].sum()), int(q[k].sum())) for k in ("cross", "mid", "line")}
        within = np.mean([(abs(q[f"{k}_mcp"] - q[k]) <= 3).mean() for k in ("cross", "mid", "line")])
        print(f"  {row}: totals MCP vs ours {tot}; player-match counts within ±3: {within:.1%} ({len(q)} rows)")


SANKEY_MD = """# {name}

Sankey data for the case match **{label}** (sample C), used by Figure 2.1c panel (b).
Generated by `src/ch2_shot_sequences.py`; definitions in `shot_adjacency.md` (section "Sankey files").
Points: {points}; excluded (no code: awarded, penalty, challenge stop, unparsed): {excluded}.
Flow is conserved at every intermediate node (checked by the script). In charted matches only.
"""


def main() -> int:
    m = pd.read_csv(SHARED / "matches_mcp.csv")
    if TRIAL:
        m = m.loc[m["match_id"].isin(sorted(m["match_id"])[:3])]
    s = load(m)
    pairs = setup_finish_pairs(s)
    cells, tops = adjacency(pairs)
    cell_lift, columns, headlines, top_lift = lift_tables(pairs)
    for c in cells:   # new fields only; existing values unchanged
        c.update(cell_lift[(c["gender"], c["surface"], c["from"], c["to"])])

    a = [c for c in cells if c["gender"] == "all" and c["surface"] == "all" and not c["masked"]]
    best = max(a, key=lambda c: c["share_of_winners"])
    conv = max(a, key=lambda c: c["conversion"])
    hl = next((h for h in headlines if h["gender"] == "all" and h["surface"] == "all"), None)
    # Headline by lift (fix.md 3.2 ⑤); the old frequency / raw-conversion sentence follows.
    summary = ((f"A few setups really do lead to winners: {hl['from']} → {hl['to']} finishes {hl['lift']:.1f} times more often "
                f"than usual ({hl['conversion']:.0%} vs {hl['column_conversion']:.1%} for all {hl['to']} finishes). ") if hl else "") + \
              (f"The most common route to a rally winner was {best['from']} followed by {best['to']} "
               f"({best['share_of_winners']:.0%} of winners); the pattern most likely to end in a winner was "
               f"{conv['from']} → {conv['to']} ({conv['conversion']:.0%} of the times it was played).")
    data = {
        "summary": summary,
        "meta": {"sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
                 "matches": int(s["match_id"].nunique()), "pairs": int(len(pairs)),
                 "rally_winners_with_setup": int(pairs["winner"].sum()),
                 "pair_rule": "a player's shot k (setup) and the same player's next shot k+2 (finish); the opponent's reply in between",
                 "direction_rule": "geometric: 'line' = straight from a side corner (hitter's corner = previous shot's direction) "
                                   "to the facing side; 'mid' = MCP code 2; otherwise 'cross' (crosscourt or inside-out). "
                                   "Returns use the hitter's hand (no previous rally shot)",
                 "ci_method": BOOT_METHOD + "; all matches of the facet are resampled, a match without the pair counting as 0 of 0",
                 "ci_method_wilson": "ci_*_wilson: Wilson 95% on pooled pairs (before the switch to the match bootstrap)",
                 "lift": "conversion of the cell / pooled conversion of its finish column (columns[]); CI: replicate cell ratio / "
                         "replicate column ratio from the same match resamples. n-weighted mean lift in every column = 1",
                 "headline_rule": f"highest lift among cells with >= {HEAD_MIN_WINNERS} winners, n >= {MASK_N} and lift CI above 1",
                 "top_lift_rule": f"three-shot endings with n >= {MASK_N}, >= {TRIPLE_MIN_WINNERS} winners and lift CI above 1; "
                                  f"{TOP_LIFT_N} highest lifts per gender (surface all); lift uses the finish column's conversion",
                 "generated_by": "src/ch2_shot_sequences.py"},
        "classes": CLASSES,
        "cells": cells,
        "top_sequences": tops,
        "columns": columns,
        "headline": headlines,
        "top_lift": top_lift,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "shot_adjacency.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

    print("=== 2.1c shot sequences verification report ===")
    print(f"live shots {len(s):,}; class shares: {s['cls'].value_counts(normalize=True).round(3).head(16).to_dict()}")
    print(f"setup→finish pairs {len(pairs):,}; winners among finishes {int(pairs['winner'].sum()):,} "
          f"(rally winners in data {int((s['outcome'] == 'winner').sum()):,}; those at shot 1 have no setup)")
    cdf = pd.DataFrame(cells)
    aa = cdf.loc[(cdf.gender == "all") & (cdf.surface == "all")]
    print(f"cells all/all: {len(aa)} of {len(CLASSES) ** 2} possible; masked {int(aa['masked'].sum())}; "
          f"share_of_winners sums to {aa['share_of_winners'].sum():.3f}")
    print(f"masked cells overall: {int(cdf['masked'].sum())} of {len(cdf)}")
    validate_directions(s, m)
    # Lift checks: every column's n-weighted mean lift is 1; triples sum to their pair cell.
    worst = 0.0
    for (g, srf), grp in cdf.groupby(["gender", "surface"]):
        for _, col in grp.groupby("to"):
            ok = col["lift"].notna()
            if not ok.any():   # a finish column with no winners has no lift
                continue
            worst = max(worst, abs((col.loc[ok, "lift"] * col.loc[ok, "n"]).sum() / col.loc[ok, "n"].sum() - 1))
    print(f"lift: max |n-weighted column mean - 1| over all facets = {worst:.2e}")
    for h in headlines:
        if h["surface"] == "all":
            print(f"  headline [{h['gender']}] {h['from']} -> {h['to']}: lift {h['lift']:.2f} [{h['lift_ci_low']:.2f}, "
                  f"{h['lift_ci_high']:.2f}], {h['winners']} winners of {h['n']}")
    for t in top_lift:
        if t["gender"] == "all":
            print(f"  top_lift {t['setup']} > {t['reply']} > {t['finish']}: lift {t['lift']:.2f} [{t['lift_ci_low']:.2f}, "
                  f"{t['lift_ci_high']:.2f}], {t['winners']}/{t['n']} (pair n {t['pair_n']})")

    top = [t for t in tops if t["gender"] == "all"][:5]
    print("CI, top sequences (all): Wilson -> match bootstrap")
    for t in top:
        print(f"  {t['setup']} > {t['reply']} > {t['finish']}: {t['conversion']:.3f} [{t['ci_low_wilson']:.3f}, {t['ci_high_wilson']:.3f}]"
              f" -> [{t['ci_low']:.3f}, {t['ci_high']:.3f}]")
    if TRIAL:   # the Sankeys are case matches, not part of the trial subset
        print("summary:", summary)
        return 0
    cases = pd.read_csv(SHARED / "case_matches.csv")
    points = pd.read_parquet(INTERIM / "points_parsed.parquet")
    for c in cases.itertuples():
        sk, chk = sankey_for(c, s, points)
        name = f"sankey_{c.match_id}.json"
        (OUT_DIR / name).write_text(json.dumps(sk, ensure_ascii=False, indent=1))
        (OUT_DIR / name).with_suffix(".md").write_text(SANKEY_MD.format(name=name, label=c.label, points=sk["points"],
                                                                       excluded=sk["excluded_points"]))
        print(f"  {c.label:<45} points {sk['points']:>3} (excl. {sk['excluded_points']}), conserved {chk['conserved']}, "
              f"in {chk['points_in']} = out {chk['points_out']}: {chk['points_in'] == chk['points_out']}; "
              f"nodes {len(sk['nodes'])}, links {len(sk['links'])}")
    print("summary:", summary)
    print(f"shot_adjacency.json {(OUT_DIR / 'shot_adjacency.json').stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
